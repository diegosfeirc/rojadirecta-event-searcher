import type { BrowserContext } from "playwright";
import { launchRojadirectaPage } from "../utils/launcher.ts";
import {
  playVideo,
  waitUntilClosed,
  type PlaybackStart,
} from "../utils/playbackUtils.ts";
import { getStreamUrls } from "../utils/searchUtils.ts";
import {
  findVideoWithQuality,
  type FoundVideo,
  type StreamSearch,
} from "../utils/videoUtils.ts";

export type SearchOptions = Pick<
  StreamSearch,
  "attemptTimeoutMs" | "onAttempt"
>;

/**
 * Searches an event on Rojadirecta and finds a video of its streams.
 * Only the winning tab stays open: the caller owns it, and the context.
 * @param context Browser context where the tabs are opened
 * @param eventName Text of the event title to look for
 * @param minimumQuality Minimum video height in pixels
 * @throws ScraperError when the site, the event or a suitable stream is not found
 */
export const searchAndFindVideo = async (
  context: BrowserContext,
  eventName: string,
  minimumQuality: number,
  options: SearchOptions = {},
): Promise<FoundVideo> => {
  // Stays open during the search: closing the last tab would close the window.
  const resultsPage = await launchRojadirectaPage(context);
  try {
    const urls = await getStreamUrls(resultsPage, eventName);
    return await findVideoWithQuality(context, urls, {
      ...options,
      eventName,
      minimumQuality,
      referer: `${new URL(resultsPage.url()).origin}/`,
    });
  } finally {
    await resultsPage.close();
  }
};

export interface WatchOptions extends SearchOptions {
  /** Limit for the video to start playing once it is found. */
  playTimeoutMs?: number;
  onPlaying?: (playback: PlaybackStart) => void;
}

/**
 * Searches an event, plays its stream and waits until the user closes the tab.
 * @throws ScraperError when the search fails, playback fails or the tab crashes
 */
export const watchEvent = async (
  context: BrowserContext,
  eventName: string,
  minimumQuality: number,
  { playTimeoutMs, onPlaying, ...searchOptions }: WatchOptions = {},
): Promise<void> => {
  const { page, video } = await searchAndFindVideo(
    context,
    eventName,
    minimumQuality,
    searchOptions,
  );
  try {
    const playback = await playVideo(page, video, playTimeoutMs);
    onPlaying?.(playback);
  } catch (error) {
    await page.close();
    throw error;
  }
  await waitUntilClosed(page);
};
