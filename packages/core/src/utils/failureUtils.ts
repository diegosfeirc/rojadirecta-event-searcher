import type { BrowserContext } from "playwright";

/** First line of an error message: Playwright appends a multi-line call log. */
export const describeFailure = (error: unknown): string =>
  error instanceof Error
    ? (error.message.split("\n")[0] ?? error.message)
    : "unknown error";

/**
 * Playwright only exports TimeoutError, so a closed browser is detected by
 * state, never by the text of an error message.
 */
export const isBrowserGone = (context: BrowserContext): boolean =>
  context.isClosed() || context.browser()?.isConnected() === false;
