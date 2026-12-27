import type { ElementHandle, Frame, Page } from "playwright";

export const STREAM_ATTEMPT_TIMEOUT_MS = 10_000;
// Cheaper than checking on every animation frame, and plenty to notice a video.
const VIDEO_POLLING_MS = 250;

export interface AttemptOptions {
  minimumQuality: number;
  /** Sent as the Referer, like a real click on the front page. */
  referer: string;
  /** Limit for the whole attempt: navigation and waiting for video. */
  attemptTimeoutMs?: number;
  /** Aborted when the user leaves: the attempt then ends at once. */
  userLeft?: AbortSignal;
}

/**
 * Navigates the page to the URL and resolves with the first <video> of the
 * minimum quality in any of its frames. Rejects when the time limit expires,
 * the navigation fails, the user leaves or the tab closes or crashes.
 */
export const findVideoOnPage = async (
  page: Page,
  url: string,
  {
    minimumQuality,
    referer,
    attemptTimeoutMs = STREAM_ATTEMPT_TIMEOUT_MS,
    userLeft,
  }: AttemptOptions,
): Promise<ElementHandle> => {
  const abort = new AbortController();
  const found = Promise.withResolvers<ElementHandle>();

  const timer = setTimeout(() => {
    found.reject(
      new Error(`no ${minimumQuality}p video within ${attemptTimeoutMs} ms`),
    );
    abort.abort();
  }, attemptTimeoutMs);
  const onClose = () => found.reject(new Error("the tab was closed"));
  const onCrash = () => found.reject(new Error("the tab crashed"));
  const onUserLeft = () => found.reject(new Error("the user left"));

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
  userLeft?.addEventListener("abort", onUserLeft, { once: true });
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
    userLeft?.removeEventListener("abort", onUserLeft);
  }
};

// Runs inside the page, so it cannot use anything from this module.
const findPlayableVideo = (minimumQuality: number) =>
  Array.from(document.querySelectorAll("video")).find(
    (video) => video.videoHeight >= minimumQuality,
  );
