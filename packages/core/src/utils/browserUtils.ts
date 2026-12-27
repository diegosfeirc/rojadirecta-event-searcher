import { chromium, type Browser } from "playwright";
import { BrowserLaunchError } from "../errors.ts";
import { describeFailure } from "./failureUtils.ts";

/**
 * Launches Chromium. The caller owns the browser and must close it.
 * @param headless Run the browser without a window
 */
export const initializeBrowser = async (headless = true): Promise<Browser> => {
  try {
    return await chromium.launch({ headless });
  } catch (error) {
    throw new BrowserLaunchError(
      `Chromium could not be launched (${describeFailure(error)}). Install it with: pnpm --filter @event-searcher/core exec playwright install chromium`,
      { cause: error },
    );
  }
};
