import type { BrowserContext } from "playwright";
import {
  playVideo,
  waitUntilClosed,
  type PlaybackOptions,
  type PlaybackStart,
} from "./playback/StreamPlayer.ts";
import {
  searchAndFindVideo,
  type SearchOptions,
} from "./searchAndFindVideo.ts";

export interface WatchOptions extends SearchOptions, PlaybackOptions {
  onPlaying?: (playback: PlaybackStart) => void;
}

/**
 * Searches an event, plays its stream and waits until the user closes the tab.
 * Like searchAndFindVideo, it needs a context of its own while it runs.
 * Closing the tab at any moment, even while the video is starting, ends the
 * session normally.
 * @throws ScraperError when the search fails, playback fails or the tab crashes
 */
export const watchEvent = async (
  context: BrowserContext,
  eventName: string,
  minimumQuality: number,
  {
    onPlaying,
    playTimeoutMs,
    fullscreenTimeoutMs,
    ...searchOptions
  }: WatchOptions = {},
): Promise<void> => {
  const { page, video } = await searchAndFindVideo(
    context,
    eventName,
    minimumQuality,
    searchOptions,
  );
  // Listening starts before playback, so that a crash at any moment ends in an
  // error instead of a wait for an event that has already fired.
  const closed = waitUntilClosed(page);
  try {
    const playback = await Promise.race([
      playVideo(page, video, { playTimeoutMs, fullscreenTimeoutMs }),
      closed.then(() => undefined),
    ]);
    if (!playback) return;
    onPlaying?.(playback);
  } catch (error) {
    // The user closed the tab while the video was starting: the session is over.
    if (page.isClosed()) return;
    await page.close();
    throw error;
  }
  await closed;
};
