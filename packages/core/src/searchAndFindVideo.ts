import type { BrowserContext, Page } from "playwright";
import { BrowserClosedError } from "./errors.ts";
import {
  getStreamUrls,
  launchRojadirectaPage,
} from "./sources/rojadirecta/RojadirectaPage.ts";
import {
  findVideoWithQuality,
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
  const resultsPage = await launchRojadirectaPage(context);
  // Closing the results tab means the user left; closing a link's tab does not.
  const userLeft = new AbortController();
  const onResultsClosed = () => userLeft.abort();
  resultsPage.once("close", onResultsClosed);
  try {
    const urls = await getStreamUrlsOrThrowIfClosed(resultsPage, eventName);
    return await findVideoWithQuality(context, urls, {
      ...options,
      eventName,
      minimumQuality,
      referer: `${new URL(resultsPage.url()).origin}/`,
      userLeft: userLeft.signal,
      keepOpen: new Set([...alreadyOpen, resultsPage]),
    });
  } finally {
    // Our own closing of the tab is not the user leaving.
    resultsPage.off("close", onResultsClosed);
    await resultsPage.close();
  }
};

const getStreamUrlsOrThrowIfClosed = async (page: Page, eventName: string) => {
  try {
    return await getStreamUrls(page, eventName);
  } catch (error) {
    if (page.isClosed()) throw new BrowserClosedError({ cause: error });
    throw error;
  }
};
