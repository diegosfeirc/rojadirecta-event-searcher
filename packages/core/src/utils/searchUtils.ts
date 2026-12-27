import type { Page } from "playwright";
import { EventNotFoundError, SourceUnavailableError } from "../errors.ts";

const EVENT_ROW = '[itemtype="http://schema.org/SportsEvent"]';
const STREAM_LINK = 'a[rel="nofollow"][target="_blank"]';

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
