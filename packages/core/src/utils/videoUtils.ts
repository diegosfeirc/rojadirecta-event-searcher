import type { BrowserContext, ElementHandle, Frame, Page } from "playwright";
import { StreamNotFoundError, type StreamAttempt } from "../errors.ts";
import { describeFailure, isBrowserGone } from "./failureUtils.ts";

export const STREAM_ATTEMPT_TIMEOUT_MS = 10_000;
// Cheaper than checking on every animation frame, and plenty to notice a video.
const VIDEO_POLLING_MS = 250;

export interface StreamSearch {
  eventName: string;
  minimumQuality: number;
  /** Sent as the Referer of every link, like a real click on the front page. */
  referer: string;
  /** Limit for the whole attempt on one link: navigation and waiting for video. */
  attemptTimeoutMs?: number;
  /** Called before each link is tried; `index` starts at 1. */
  onAttempt?: (index: number, total: number) => void;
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
 * @throws StreamNotFoundError when no link serves a suitable video
 */
export const findVideoWithQuality = async (
  context: BrowserContext,
  urls: readonly string[],
  search: StreamSearch,
): Promise<FoundVideo> => {
  const knownPages = new Set(context.pages());
  const attempts: StreamAttempt[] = [];
  let winner: FoundVideo | undefined;

  try {
    for (const [index, url] of urls.entries()) {
      search.onAttempt?.(index + 1, urls.length);
      const outcome = await tryLink(context, url, search, knownPages);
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
    await closeStrayPages(context, withPage(knownPages, winner?.page));
  }
};

const tryLink = async (
  context: BrowserContext,
  url: string,
  search: StreamSearch,
  knownPages: ReadonlySet<Page>,
): Promise<FoundVideo | FailedAttempt> => {
  const page = await context.newPage();
  // No await between newPage and the listener: from here on, every new tab is a popup.
  const closePopup = (popup: Page) => {
    if (popup !== page) popup.close().catch(() => undefined);
  };
  context.on("page", closePopup);

  let outcome: FoundVideo | FailedAttempt | undefined;
  try {
    // A slow popup of an earlier attempt may have appeared before the listener.
    await closeStrayPages(context, withPage(knownPages, page));
    outcome = await waitForVideo(context, page, url, search);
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
    return { page, video: await navigateAndFindVideo(page, url, search) };
  } catch (error) {
    if (isBrowserGone(context)) {
      throw new Error("The browser was closed during the search.", {
        cause: error,
      });
    }
    return { reason: describeFailure(error) };
  }
};

/**
 * Resolves with the first <video> of the minimum quality in any frame of the
 * page, and rejects when the time limit expires, the navigation fails or the
 * tab closes or crashes.
 */
const navigateAndFindVideo = async (
  page: Page,
  url: string,
  {
    minimumQuality,
    referer,
    attemptTimeoutMs = STREAM_ATTEMPT_TIMEOUT_MS,
  }: StreamSearch,
): Promise<ElementHandle> => {
  const abort = new AbortController();
  const found = Promise.withResolvers<ElementHandle>();
  // Handled from the start: the time limit can expire while goto is pending.
  found.promise.catch(() => undefined);

  const timer = setTimeout(() => {
    found.reject(
      new Error(`no ${minimumQuality}p video within ${attemptTimeoutMs} ms`),
    );
    abort.abort();
  }, attemptTimeoutMs);
  const onClose = () => found.reject(new Error("the tab was closed"));
  const onCrash = () => found.reject(new Error("the tab crashed"));

  const watchedFrames = new WeakSet<Frame>();
  const watchFrame = (frame: Frame) => {
    if (watchedFrames.has(frame)) return;
    watchedFrames.add(frame);
    frame
      .waitForFunction(findPlayableVideo, minimumQuality, {
        polling: VIDEO_POLLING_MS,
        timeout: 0,
        signal: abort.signal,
      })
      .then(
        (handle) => {
          const video = handle.asElement();
          if (video) found.resolve(video);
        },
        (error: unknown) => {
          // An ad iframe that unmounts, or the end of the attempt, is not a failure.
          if (abort.signal.aborted || frame.isDetached() || page.isClosed()) {
            return;
          }
          found.reject(error);
        },
      );
  };

  page.once("close", onClose);
  page.once("crash", onCrash);
  page.on("frameattached", watchFrame);
  try {
    page
      .goto(url, {
        waitUntil: "commit",
        referer,
        timeout: 0,
        signal: abort.signal,
      })
      .then(() => page.frames().forEach(watchFrame))
      .catch((error: unknown) => found.reject(error));
    return await found.promise;
  } finally {
    clearTimeout(timer);
    abort.abort();
    page.off("close", onClose);
    page.off("crash", onCrash);
    page.off("frameattached", watchFrame);
  }
};

// Runs inside the page, so it cannot use anything from this module.
const findPlayableVideo = (minimumQuality: number) =>
  Array.from(document.querySelectorAll("video")).find(
    (video) => video.videoHeight >= minimumQuality,
  );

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
