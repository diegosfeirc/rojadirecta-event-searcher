import type { BrowserContext } from "playwright";
import { RojadirectaPage } from "./sources/rojadirecta/RojadirectaPage.ts";
import {
  StreamFinder,
  type FoundVideo,
  type StreamSearch,
} from "./streams/StreamFinder.ts";

export type SearchOptions = Pick<
  StreamSearch,
  "attemptTimeoutMs" | "onAttempt"
>;

/**
 * Searches an event on Rojadirecta and finds a video of its streams.
 * Only the winning tab stays open: the caller owns it, and the context.
 * The search owns every other tab of the context while it runs, so a context
 * supports one search at a time: use one context per search to run several in
 * parallel.
 * @param context Browser context where the tabs are opened
 * @param eventName Text of the event title to look for
 * @param minimumQuality Minimum video height in pixels
 * @throws ScraperError when the site, the event or a suitable stream is not
 * found, or when the user closes the window or the browser meanwhile
 */
export const searchAndFindVideo = async (
  context: BrowserContext,
  eventName: string,
  minimumQuality: number,
  options: SearchOptions = {},
): Promise<FoundVideo> => {
  // Taken before the front page opens, so that its popups are closed too.
  const alreadyOpen = new Set(context.pages());
  // Stays open during the search: closing the last tab would close the window.
  const results = await RojadirectaPage.open(context);
  // Closing the results tab means the user left; closing a link's tab does not.
  const userLeft = new AbortController();
  const onResultsClosed = () => userLeft.abort();
  results.page.once("close", onResultsClosed);
  try {
    const urls = await results.findStreamUrls(eventName);
    const finder = new StreamFinder(context, {
      ...options,
      eventName,
      minimumQuality,
      referer: results.referer,
      userLeft: userLeft.signal,
      keepOpen: new Set([...alreadyOpen, results.page]),
    });
    return await finder.find(urls);
  } finally {
    // Our own closing of the tab is not the user leaving.
    results.page.off("close", onResultsClosed);
    await results.close();
  }
};
