import type { BrowserContext, Page } from "playwright";
import { openTab, wasClosedMeanwhile } from "../../chromium/tabs.ts";
import {
  BrowserClosedError,
  describeFailure,
  EventNotFoundError,
  SourceUnavailableError,
} from "../../errors.ts";

export const ROJADIRECTA_URL = "http://www.rojadirecta.eu/";

const EVENT_ROW = '[itemtype="http://schema.org/SportsEvent"]';
const STREAM_LINK = 'a[rel="nofollow"][target="_blank"]';

/**
 * Opens the Rojadirecta front page in a new tab of the context.
 * The caller must close the tab.
 * @throws BrowserClosedError when the tab or the browser is closed meanwhile
 * @throws SourceUnavailableError when the page cannot be loaded
 */
export const launchRojadirectaPage = async (
  context: BrowserContext,
): Promise<Page> => {
  const page = await openTab(context);
  try {
    // The events are already in the HTML: a slow external script must not fail the load.
    await page.goto(ROJADIRECTA_URL, { waitUntil: "domcontentloaded" });
  } catch (error) {
    const closedByUser = await wasClosedMeanwhile(context, page);
    if (!page.isClosed()) await page.close();
    if (closedByUser) throw new BrowserClosedError({ cause: error });
    throw new SourceUnavailableError(ROJADIRECTA_URL, describeFailure(error), {
      cause: error,
    });
  }
  return page;
};

/**
 * Reads the stream URLs of an event straight from the page: every event and
 * its links are already in the HTML, so there is nothing to click or expand.
 * @param page Rojadirecta front page
 * @param eventName Text of the event title to look for
 * @returns The distinct http(s) URLs of the first matching event
 */
export const getStreamUrls = async (
  page: Page,
  eventName: string,
): Promise<string[]> => {
  const rows = page.locator(EVENT_ROW);
  if ((await rows.count()) === 0) {
    throw new SourceUnavailableError(page.url(), "the page lists no events");
  }

  // Only the title: the whole row also contains channel names.
  const row = rows
    .filter({ has: page.locator(".menutitle", { hasText: eventName }) })
    .first();
  if ((await row.count()) === 0) throw new EventNotFoundError(eventName);

  const urls = await row
    .locator(STREAM_LINK)
    .evaluateAll((links: HTMLAnchorElement[]) =>
      links.map((link) => link.href).filter((href) => /^https?:/.test(href)),
    );
  return [...new Set(urls)];
};
