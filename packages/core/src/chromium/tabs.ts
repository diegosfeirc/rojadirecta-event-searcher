import type { BrowserContext, Page } from "playwright";
import { BrowserClosedError } from "../errors.ts";

/**
 * Opens a tab. It only fails when the browser or its window is closing.
 * @throws BrowserClosedError
 */
export const openTab = async (context: BrowserContext): Promise<Page> => {
  try {
    return await context.newPage();
  } catch (error) {
    throw new BrowserClosedError({ cause: error });
  }
};

/**
 * Playwright only exports TimeoutError, so a closed browser is detected by
 * state, never by the text of an error message.
 */
export const isBrowserGone = (context: BrowserContext): boolean =>
  context.isClosed() || context.browser()?.isConnected() === false;

// The tabs of a closing window close one after the other, and the browser
// disconnects a moment later: wait before taking a closed tab for a site problem.
export const WINDOW_CLOSE_GRACE_MS = 500;

/**
 * Whether the tab or the browser was closed, after giving a close that is
 * still on its way the time to arrive. Use it after a failure on that tab.
 */
export const wasClosedMeanwhile = async (
  context: BrowserContext,
  page: Page,
): Promise<boolean> => {
  if (!page.isClosed() && !isBrowserGone(context)) {
    await page
      .waitForEvent("close", { timeout: WINDOW_CLOSE_GRACE_MS })
      .catch(() => undefined);
  }
  return page.isClosed() || isBrowserGone(context);
};
