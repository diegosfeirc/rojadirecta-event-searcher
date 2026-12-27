import type { ElementHandle, Page } from "playwright";
import { PlaybackError } from "../errors.ts";
import { describeFailure } from "./failureUtils.ts";

export const PLAY_TIMEOUT_MS = 15_000;

export interface PlaybackStart {
  /** False when the page forbids full screen. The video plays anyway. */
  fullscreen: boolean;
}

/**
 * Unmutes the video, plays it and tries to make it full screen.
 * @throws PlaybackError when play() is rejected or does not start in time
 */
export const playVideo = async (
  page: Page,
  video: ElementHandle,
  playTimeoutMs = PLAY_TIMEOUT_MS,
): Promise<PlaybackStart> => {
  await page.bringToFront();
  try {
    await video.evaluate(unmuteAndPlay, playTimeoutMs);
  } catch (error) {
    throw new PlaybackError(
      `The video did not start: ${describeFailure(error)}`,
      {
        cause: error,
      },
    );
  }
  return { fullscreen: await enterFullscreen(video) };
};

/**
 * Resolves when the tab is closed, which is how the user ends the session.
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
const unmuteAndPlay = async (video: HTMLVideoElement, timeoutMs: number) => {
  video.muted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // play() can stay pending forever on a stalled stream.
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`play() did not start within ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  try {
    await Promise.race([video.play(), timedOut]);
  } finally {
    clearTimeout(timer);
  }
};

const enterFullscreen = async (video: ElementHandle): Promise<boolean> => {
  try {
    await video.evaluate((element: HTMLVideoElement) =>
      element.requestFullscreen(),
    );
    return true;
  } catch {
    // An iframe can forbid full screen; the video is still visible.
    return false;
  }
};
