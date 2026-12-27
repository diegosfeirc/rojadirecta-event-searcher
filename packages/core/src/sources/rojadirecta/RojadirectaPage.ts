import type { BrowserContext, Locator, Page } from "playwright";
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

/** The Rojadirecta front page, where every event lists its stream links. */
export class RojadirectaPage {
  /** The tab of the front page. */
  readonly page: Page;

  private constructor(page: Page) {
    this.page = page;
  }

  /**
   * Opens the front page in a new tab of the context. The caller must close it.
   * @throws BrowserClosedError when the tab or the browser is closed meanwhile
   * @throws SourceUnavailableError when the page cannot be loaded
   */
  static async open(context: BrowserContext): Promise<RojadirectaPage> {
    const page = await openTab(context);
    try {
      // The events are already in the HTML: a slow external script must not fail the load.
      await page.goto(ROJADIRECTA_URL, { waitUntil: "domcontentloaded" });
    } catch (error) {
      const closedByUser = await wasClosedMeanwhile(context, page);
      if (!page.isClosed()) await page.close();
      if (closedByUser) throw new BrowserClosedError({ cause: error });
      throw new SourceUnavailableError(
        ROJADIRECTA_URL,
        describeFailure(error),
        { cause: error },
      );
    }
    return new RojadirectaPage(page);
  }

  /** What the site sees as the previous page when a link is opened, like a real click. */
  get referer(): string {
    return `${new URL(this.page.url()).origin}/`;
  }

  /**
   * Reads the stream URLs of an event straight from the page: every event and
   * its links are already in the HTML, so there is nothing to click or expand.
   * @param eventName Text of the event title to look for
   * @returns The distinct http(s) URLs of the first matching event
   * @throws SourceUnavailableError when the page lists no events
   * @throws EventNotFoundError when no event matches
   * @throws BrowserClosedError when the tab is closed meanwhile
   */
  async findStreamUrls(eventName: string): Promise<string[]> {
    try {
      return await this.readLinks(await this.findEventRow(eventName));
    } catch (error) {
      if (this.page.isClosed()) throw new BrowserClosedError({ cause: error });
      throw error;
    }
  }

  async close(): Promise<void> {
    await this.page.close();
  }

  private async findEventRow(eventName: string): Promise<Locator> {
    const rows = this.page.locator(EVENT_ROW);
    if ((await rows.count()) === 0) {
      throw new SourceUnavailableError(
        this.page.url(),
        "the page lists no events",
      );
    }

    // Only the title: the whole row also contains channel names.
    const row = rows
      .filter({
        has: this.page.locator(".menutitle", { hasText: eventName }),
      })
      .first();
    if ((await row.count()) === 0) throw new EventNotFoundError(eventName);
    return row;
  }

  private async readLinks(row: Locator): Promise<string[]> {
    const urls = await row
      .locator(STREAM_LINK)
      .evaluateAll((links: HTMLAnchorElement[]) =>
        links.map((link) => link.href).filter((href) => /^https?:/.test(href)),
      );
    return [...new Set(urls)];
  }
}
