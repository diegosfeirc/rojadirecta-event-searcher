import { setTimeout as sleep } from "node:timers/promises";
import type { BrowserContext, ElementHandle, Page } from "playwright";
import { isBrowserGone, WINDOW_CLOSE_GRACE_MS } from "../chromium/tabs.ts";
import {
  BrowserClosedError,
  describeFailure,
  StreamNotFoundError,
  type StreamAttempt,
} from "../errors.ts";
import { StreamTab, type AttemptOptions } from "./StreamTab.ts";

export interface StreamSearch extends AttemptOptions {
  eventName: string;
  /** Called before each link is tried; `index` starts at 1. */
  onAttempt?: (index: number, total: number) => void;
  /** Tabs to leave open. Defaults to the tabs open when the finder is created. */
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
 */
export class StreamFinder {
  private readonly context: BrowserContext;
  private readonly search: StreamSearch;
  private readonly keepOpen: ReadonlySet<Page>;

  constructor(context: BrowserContext, search: StreamSearch) {
    this.context = context;
    this.search = search;
    this.keepOpen = search.keepOpen ?? new Set(context.pages());
  }

  /**
   * @throws StreamNotFoundError when no link serves a suitable video
   * @throws BrowserClosedError when the user leaves
   */
  async find(urls: readonly string[]): Promise<FoundVideo> {
    const attempts: StreamAttempt[] = [];
    let winner: FoundVideo | undefined;

    try {
      for (const [index, url] of urls.entries()) {
        this.throwIfUserLeft();
        this.search.onAttempt?.(index + 1, urls.length);
        const outcome = await this.tryLink(url);
        if ("reason" in outcome) {
          attempts.push({ url, reason: outcome.reason });
          continue;
        }
        winner = outcome;
        return winner;
      }
      throw new StreamNotFoundError(
        this.search.eventName,
        this.search.minimumQuality,
        attempts,
      );
    } finally {
      await this.closeStrayPages(winner?.page);
    }
  }

  private async tryLink(url: string): Promise<FoundVideo | FailedAttempt> {
    const tab = await StreamTab.open(this.context, this.search);
    // No await between the tab and the listener: from here on, every new tab is a popup.
    const closePopup = (popup: Page) => {
      if (popup !== tab.page) popup.close().catch(() => undefined);
    };
    this.context.on("page", closePopup);

    let outcome: FoundVideo | FailedAttempt | undefined;
    try {
      // The user may have left while the tab was opening.
      this.throwIfUserLeft();
      // A slow popup of an earlier attempt may have appeared before the listener.
      await this.closeStrayPages(tab.page);
      outcome = await this.waitForVideo(tab, url);
      if ("reason" in outcome) await this.waitForWindowToClose();
      return outcome;
    } finally {
      this.context.off("page", closePopup);
      if (!outcome || "reason" in outcome) await tab.close();
    }
  }

  private async waitForVideo(
    tab: StreamTab,
    url: string,
  ): Promise<FoundVideo | FailedAttempt> {
    try {
      return { page: tab.page, video: await tab.findVideo(url) };
    } catch (error) {
      this.throwIfUserLeft(error);
      return { reason: describeFailure(error) };
    }
  }

  /**
   * A failure may be the first sign of a closing window: its tabs close one after
   * the other. Do not open another tab until the results tab has had the time to
   * close too, which ends the wait at once.
   */
  private async waitForWindowToClose() {
    const { userLeft } = this.search;
    await sleep(WINDOW_CLOSE_GRACE_MS, undefined, { signal: userLeft }).catch(
      () => undefined,
    );
    this.throwIfUserLeft();
  }

  private throwIfUserLeft(cause?: unknown) {
    if (this.search.userLeft?.aborted || isBrowserGone(this.context)) {
      throw new BrowserClosedError({ cause });
    }
  }

  /** Closes every tab that is neither in `keepOpen` nor `besides`. */
  private async closeStrayPages(besides?: Page): Promise<void> {
    await Promise.all(
      this.context
        .pages()
        .filter((page) => page !== besides && !this.keepOpen.has(page))
        .map((page) => page.close()),
    );
  }
}
