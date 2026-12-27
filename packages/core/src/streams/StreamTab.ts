import type { BrowserContext, ElementHandle, Frame, Page } from "playwright";
import { openTab } from "../chromium/tabs.ts";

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
 * A tab that tries one stream link. It serves a single attempt: once
 * `findVideo` ends, open another tab for the next link.
 */
export class StreamTab {
  readonly page: Page;
  private readonly minimumQuality: number;
  private readonly referer: string;
  private readonly attemptTimeoutMs: number;
  private readonly userLeft: AbortSignal | undefined;
  private readonly found = Promise.withResolvers<ElementHandle>();
  private readonly abort = new AbortController();
  private readonly watchedFrames = new WeakSet<Frame>();
  private timer: NodeJS.Timeout | undefined;

  private readonly onClose = () =>
    this.found.reject(new Error("the tab was closed"));
  private readonly onCrash = () =>
    this.found.reject(new Error("the tab crashed"));
  private readonly onUserLeft = () =>
    this.found.reject(new Error("the user left"));
  private readonly watchFrame = (frame: Frame) => {
    if (this.watchedFrames.has(frame)) return;
    this.watchedFrames.add(frame);
    frame
      .waitForFunction(findPlayableVideo, this.minimumQuality, {
        polling: VIDEO_POLLING_MS,
        timeout: 0,
        signal: this.abort.signal,
      })
      .then(
        (handle) => {
          const video = handle.asElement();
          if (video) this.found.resolve(video);
        },
        (error: unknown) => {
          // An ad iframe that unmounts, or the end of the attempt, is not a failure.
          if (
            this.abort.signal.aborted ||
            frame.isDetached() ||
            this.page.isClosed()
          ) {
            return;
          }
          this.found.reject(error);
        },
      );
  };

  private constructor(
    page: Page,
    {
      minimumQuality,
      referer,
      attemptTimeoutMs = STREAM_ATTEMPT_TIMEOUT_MS,
      userLeft,
    }: AttemptOptions,
  ) {
    this.page = page;
    this.minimumQuality = minimumQuality;
    this.referer = referer;
    this.attemptTimeoutMs = attemptTimeoutMs;
    this.userLeft = userLeft;
  }

  /**
   * Opens the tab for an attempt with these options. The caller must close it,
   * unless it keeps the video. Nothing is watched until `findVideo`.
   * @throws BrowserClosedError when the browser or its window is closing
   */
  static async open(
    context: BrowserContext,
    options: AttemptOptions,
  ): Promise<StreamTab> {
    return new StreamTab(await openTab(context), options);
  }

  /**
   * Navigates the tab to the URL and resolves with the first <video> of the
   * minimum quality in any of its frames. Rejects when the time limit expires,
   * the navigation fails, the user leaves or the tab closes or crashes.
   * The tab stays open and the caller owns it.
   */
  async findVideo(url: string): Promise<ElementHandle> {
    // A second call would return the video of the first one.
    if (this.timer) throw new Error("A StreamTab serves a single attempt.");
    // An abort that already happened would never reach the listener.
    if (this.userLeft?.aborted) throw new Error("the user left");
    this.startTimer();
    this.listen();
    try {
      this.navigate(url);
      return await this.found.promise;
    } finally {
      this.dispose();
    }
  }

  async close(): Promise<void> {
    await this.page.close();
  }

  private startTimer() {
    this.timer = setTimeout(() => {
      this.found.reject(
        new Error(
          `no ${this.minimumQuality}p video within ${this.attemptTimeoutMs} ms`,
        ),
      );
      this.abort.abort();
    }, this.attemptTimeoutMs);
  }

  private listen() {
    this.page.once("close", this.onClose);
    this.page.once("crash", this.onCrash);
    this.page.on("frameattached", this.watchFrame);
    this.userLeft?.addEventListener("abort", this.onUserLeft, { once: true });
  }

  /** Ends the attempt: no timer, no pending wait and no listener stays behind. */
  private dispose() {
    clearTimeout(this.timer);
    this.abort.abort();
    this.page.off("close", this.onClose);
    this.page.off("crash", this.onCrash);
    this.page.off("frameattached", this.watchFrame);
    this.userLeft?.removeEventListener("abort", this.onUserLeft);
  }

  private navigate(url: string) {
    this.page
      .goto(url, {
        waitUntil: "commit",
        referer: this.referer,
        timeout: 0,
        signal: this.abort.signal,
      })
      .then(() => this.page.frames().forEach(this.watchFrame))
      .catch((error: unknown) => this.found.reject(error));
  }
}

// Runs inside the page, so it cannot use anything from this module.
const findPlayableVideo = (minimumQuality: number) =>
  Array.from(document.querySelectorAll("video")).find(
    (video) => video.videoHeight >= minimumQuality,
  );
