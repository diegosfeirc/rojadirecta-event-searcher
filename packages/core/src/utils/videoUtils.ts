import { setTimeout as sleep } from "node:timers/promises";
import type { BrowserContext, ElementHandle, Page } from "playwright";
import {
  BrowserClosedError,
  StreamNotFoundError,
  type StreamAttempt,
} from "../errors.ts";
import { findVideoOnPage, type AttemptOptions } from "./attemptUtils.ts";
import { openTab } from "./browserUtils.ts";
import {
  describeFailure,
  isBrowserGone,
  WINDOW_CLOSE_GRACE_MS,
} from "./failureUtils.ts";

export interface StreamSearch extends AttemptOptions {
  eventName: string;
  /** Called before each link is tried; `index` starts at 1. */
  onAttempt?: (index: number, total: number) => void;
  /** Tabs to leave open. Defaults to the tabs open when the search starts. */
  keepOpen?: ReadonlySet<Page>;
}

export interface FoundVideo {
  /** The tab that holds the video. The caller owns it. */
  page: Page;
  video: ElementHandle;
}

interface FailedAttempt {
  reason: string;
}

/**
 * Opens each URL in its own tab until one shows a video of the minimum quality.
 * Any other tab that appears meanwhile is a popup of the site and is closed.
 * A tab that closes on its own only skips its link. Once `userLeft` aborts, or
 * the browser closes, the search ends at once and opens no further tab.
 * @throws StreamNotFoundError when no link serves a suitable video
 * @throws BrowserClosedError when the user leaves
 */
export const findVideoWithQuality = async (
  context: BrowserContext,
  urls: readonly string[],
  search: StreamSearch,
): Promise<FoundVideo> => {
  const keepOpen = search.keepOpen ?? new Set(context.pages());
  const attempts: StreamAttempt[] = [];
  let winner: FoundVideo | undefined;

  try {
    for (const [index, url] of urls.entries()) {
      throwIfUserLeft(context, search.userLeft);
      search.onAttempt?.(index + 1, urls.length);
      const outcome = await tryLink(context, url, search, keepOpen);
      if ("reason" in outcome) {
        attempts.push({ url, reason: outcome.reason });
        continue;
      }
      winner = outcome;
      return winner;
    }
    throw new StreamNotFoundError(
      search.eventName,
      search.minimumQuality,
      attempts,
    );
  } finally {
    await closeStrayPages(context, withPage(keepOpen, winner?.page));
  }
};

const tryLink = async (
  context: BrowserContext,
  url: string,
  search: StreamSearch,
  keepOpen: ReadonlySet<Page>,
): Promise<FoundVideo | FailedAttempt> => {
  const page = await openTab(context);
  // No await between the tab and the listener: from here on, every new tab is a popup.
  const closePopup = (popup: Page) => {
    if (popup !== page) popup.close().catch(() => undefined);
  };
  context.on("page", closePopup);

  let outcome: FoundVideo | FailedAttempt | undefined;
  try {
    // The user may have left while the tab was opening.
    throwIfUserLeft(context, search.userLeft);
    // A slow popup of an earlier attempt may have appeared before the listener.
    await closeStrayPages(context, withPage(keepOpen, page));
    outcome = await waitForVideo(context, page, url, search);
    if ("reason" in outcome) await waitForWindowToClose(context, search);
    return outcome;
  } finally {
    context.off("page", closePopup);
    if (!outcome || "reason" in outcome) await page.close();
  }
};

const waitForVideo = async (
  context: BrowserContext,
  page: Page,
  url: string,
  search: StreamSearch,
): Promise<FoundVideo | FailedAttempt> => {
  try {
    return { page, video: await findVideoOnPage(page, url, search) };
  } catch (error) {
    throwIfUserLeft(context, search.userLeft, error);
    return { reason: describeFailure(error) };
  }
};

/**
 * A failure may be the first sign of a closing window: its tabs close one after
 * the other. Do not open another tab until the results tab has had the time to
 * close too, which ends the wait at once.
 */
const waitForWindowToClose = async (
  context: BrowserContext,
  { userLeft }: StreamSearch,
) => {
  await sleep(WINDOW_CLOSE_GRACE_MS, undefined, { signal: userLeft }).catch(
    () => undefined,
  );
  throwIfUserLeft(context, userLeft);
};

const throwIfUserLeft = (
  context: BrowserContext,
  userLeft: AbortSignal | undefined,
  cause?: unknown,
) => {
  if (userLeft?.aborted || isBrowserGone(context)) {
    throw new BrowserClosedError({ cause });
  }
};

const withPage = (pages: ReadonlySet<Page>, page: Page | undefined) =>
  new Set(page ? [...pages, page] : pages);

const closeStrayPages = async (
  context: BrowserContext,
  keep: ReadonlySet<Page>,
): Promise<void> => {
  await Promise.all(
    context
      .pages()
      .filter((page) => !keep.has(page))
      .map((page) => page.close()),
  );
};
