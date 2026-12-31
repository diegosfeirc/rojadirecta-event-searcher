import { BrowserLaunchError, describeFailure } from "../errors.ts";

/** The error for a Chromium that did not start, with the fix for the usual cause. */
export const launchError = (error: unknown): BrowserLaunchError =>
  new BrowserLaunchError(
    `Chromium could not be launched (${describeFailure(error)}). Install it with: pnpm --filter @event-searcher/core exec playwright install chromium`,
    { cause: error },
  );
