import type { BrowserContext } from "playwright";
import {
  StreamPlayer,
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
  const player = new StreamPlayer(page, video, {
    playTimeoutMs,
    fullscreenTimeoutMs,
  });
  await player.playUntilClosed(onPlaying);
};
