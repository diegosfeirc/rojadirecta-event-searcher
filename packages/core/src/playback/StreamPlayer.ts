import type { ElementHandle, Page } from "playwright";
import { describeFailure, PlaybackError } from "../errors.ts";

export const PLAY_TIMEOUT_MS = 15_000;
export const FULLSCREEN_TIMEOUT_MS = 5_000;

export interface PlaybackOptions {
  /** Limit for play() to start. */
  playTimeoutMs?: number;
  /** Limit for the full screen request. Expiring means no full screen. */
  fullscreenTimeoutMs?: number;
}

export interface PlaybackStart {
  /** False when the page forbids full screen. The video plays anyway. */
  fullscreen: boolean;
}

/**
 * Plays the video of a tab and follows the tab until the user closes it, which
 * is how the user ends the session. The tab is watched from the moment the
 * player is created, so a crash at any moment ends in an error instead of a
 * wait for an event that has already fired.
 */
export class StreamPlayer {
  private readonly page: Page;
  private readonly video: ElementHandle;
  private readonly playTimeoutMs: number;
  private readonly fullscreenTimeoutMs: number;
  private readonly closed: Promise<void>;

  constructor(
    page: Page,
    video: ElementHandle,
    {
      playTimeoutMs = PLAY_TIMEOUT_MS,
      fullscreenTimeoutMs = FULLSCREEN_TIMEOUT_MS,
    }: PlaybackOptions = {},
  ) {
    this.page = page;
    this.video = video;
    this.playTimeoutMs = playTimeoutMs;
    this.fullscreenTimeoutMs = fullscreenTimeoutMs;
    this.closed = this.watchClose();
    // It can reject before anyone awaits it: without a handler, that would
    // crash the process as an unhandled rejection.
    this.closed.catch(() => undefined);
  }

  /**
   * Unmutes the video, plays it and tries to make it full screen.
   * @throws PlaybackError when the tab is gone, or play() is rejected or does
   * not start in time
   */
  async play(): Promise<PlaybackStart> {
    try {
      await this.page.bringToFront();
      await within(
        this.video.evaluate(unmuteAndPlay),
        this.playTimeoutMs,
        "play()",
      );
    } catch (error) {
      throw new PlaybackError(
        `The video did not start: ${describeFailure(error)}`,
        { cause: error },
      );
    }
    return { fullscreen: await this.enterFullscreen() };
  }

  /**
   * Resolves when the tab is closed.
   * @throws PlaybackError when the tab crashes
   */
  waitUntilClosed(): Promise<void> {
    return this.closed;
  }

  /**
   * Plays the video, calls `onPlaying` once it plays, and resolves when the
   * tab is closed. Closing the tab at any moment, even while the video is
   * starting, ends it normally.
   * @throws PlaybackError when playback fails or the tab crashes
   */
  async playUntilClosed(
    onPlaying?: (start: PlaybackStart) => void,
  ): Promise<void> {
    try {
      const start = await Promise.race([
        this.play(),
        this.closed.then(() => undefined),
      ]);
      if (!start) return;
      onPlaying?.(start);
    } catch (error) {
      // The user closed the tab while the video was starting: the session is over.
      if (this.page.isClosed()) return;
      await this.page.close();
      throw error;
    }
    await this.closed;
  }

  private async watchClose(): Promise<void> {
    if (this.page.isClosed()) return;
    try {
      await this.page.waitForEvent("close", { timeout: 0 });
    } catch (error) {
      throw new PlaybackError("The tab crashed while the video was playing.", {
        cause: error,
      });
    }
  }

  private async enterFullscreen(): Promise<boolean> {
    try {
      await within(
        this.video.evaluate((element: HTMLVideoElement) =>
          element.requestFullscreen(),
        ),
        this.fullscreenTimeoutMs,
        "requestFullscreen()",
      );
      return true;
    } catch {
      // An iframe can forbid full screen, or never answer; the video is still visible.
      return false;
    }
  }
}

// Runs inside the page, so it cannot use anything from this module.
const unmuteAndPlay = (video: HTMLVideoElement) => {
  video.muted = false;
  return video.play();
};

/** Both play() and requestFullscreen() can stay pending forever on a stalled page. */
const within = async (
  work: Promise<unknown>,
  timeoutMs: number,
  what: string,
): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} did not start within ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  try {
    await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
};
