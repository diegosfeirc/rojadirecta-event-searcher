import type { ElementHandle, Page } from "playwright";
import { PlaybackError } from "../errors.ts";
import { describeFailure } from "./failureUtils.ts";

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
 * Unmutes the video, plays it and tries to make it full screen.
 * @throws PlaybackError when the tab is gone, or play() is rejected or does
 * not start in time
 */
export const playVideo = async (
  page: Page,
  video: ElementHandle,
  {
    playTimeoutMs = PLAY_TIMEOUT_MS,
    fullscreenTimeoutMs = FULLSCREEN_TIMEOUT_MS,
  }: PlaybackOptions = {},
): Promise<PlaybackStart> => {
  try {
    await page.bringToFront();
    await within(video.evaluate(unmuteAndPlay), playTimeoutMs, "play()");
  } catch (error) {
    throw new PlaybackError(
      `The video did not start: ${describeFailure(error)}`,
      { cause: error },
    );
  }
  return { fullscreen: await enterFullscreen(video, fullscreenTimeoutMs) };
};

/**
 * Resolves when the tab is closed, which is how the user ends the session.
 * It only sees a crash that happens after the call, so call it before
 * anything else that takes time, and keep a handler on the promise.
 * @throws PlaybackError when the tab crashes
 */
export const waitUntilClosed = async (page: Page): Promise<void> => {
  if (page.isClosed()) return;
  try {
    await page.waitForEvent("close", { timeout: 0 });
  } catch (error) {
    throw new PlaybackError("The tab crashed while the video was playing.", {
      cause: error,
    });
  }
};

// Runs inside the page, so it cannot use anything from this module.
const unmuteAndPlay = (video: HTMLVideoElement) => {
  video.muted = false;
  return video.play();
};

const enterFullscreen = async (
  video: ElementHandle,
  timeoutMs: number,
): Promise<boolean> => {
  try {
    await within(
      video.evaluate((element: HTMLVideoElement) =>
        element.requestFullscreen(),
      ),
      timeoutMs,
      "requestFullscreen()",
    );
    return true;
  } catch {
    // An iframe can forbid full screen, or never answer; the video is still visible.
    return false;
  }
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
