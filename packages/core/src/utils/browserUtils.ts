import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "playwright";
import { BrowserClosedError, BrowserLaunchError } from "../errors.ts";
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
