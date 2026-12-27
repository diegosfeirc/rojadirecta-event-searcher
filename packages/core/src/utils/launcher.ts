import type { BrowserContext, Page } from "playwright";
import { SourceUnavailableError } from "../errors.ts";
import { describeFailure, isBrowserGone } from "./failureUtils.ts";

export const ROJADIRECTA_URL = "http://www.rojadirecta.eu/";

/**
 * Opens the Rojadirecta front page in a new tab of the context.
 * The caller must close the tab.
 */
export const launchRojadirectaPage = async (
  context: BrowserContext,
): Promise<Page> => {
  const page = await context.newPage();
  try {
    // The events are already in the HTML: a slow external script must not fail the load.
    await page.goto(ROJADIRECTA_URL, { waitUntil: "domcontentloaded" });
  } catch (error) {
    await page.close();
    if (isBrowserGone(context)) throw error;
    throw new SourceUnavailableError(ROJADIRECTA_URL, describeFailure(error), {
      cause: error,
    });
  }
  return page;
};
