import type { BrowserContext, Page } from "playwright";
import { BrowserClosedError, SourceUnavailableError } from "../errors.ts";
import { openTab } from "./browserUtils.ts";
import { describeFailure, wasClosedMeanwhile } from "./failureUtils.ts";

export const ROJADIRECTA_URL = "http://www.rojadirecta.eu/";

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
