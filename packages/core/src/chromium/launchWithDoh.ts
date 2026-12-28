import { chromium, type Browser } from "playwright";
import { BrowserLaunchError, describeFailure } from "../errors.ts";
import { DohProfile } from "./DohProfile.ts";
import { launchError } from "./launchError.ts";

/**
 * Launches the full Chromium with its DNS over HTTPS in `secure` mode: it does
 * not fall back to the system DNS if the resolver fails.
 * Its temporary profile is removed shortly after the browser closes, or when
 * the process exits.
 * @throws BrowserLaunchError
 */
export const launchWithDoh = async (
  dohResolver: string,
  headless: boolean,
): Promise<Browser> => {
  let profile;
  try {
    profile = await DohProfile.create(dohResolver);
  } catch (error) {
    throw new BrowserLaunchError(
      `The profile folder of the browser could not be created (${describeFailure(error)}).`,
      { cause: error },
    );
  }
  let context;
  try {
    context = await chromium.launchPersistentContext(profile.directory, {
      headless,
      channel: "chromium", // the headless shell ignores DNS over HTTPS
    });
  } catch (error) {
    profile.remove();
    throw launchError(error);
  }
  profile.removeAtExit();
  const browser = context.browser();
  if (browser === null) {
    // Chromium is running: close it, or it would outlive the failure.
    await context.close().catch(() => undefined);
    profile.remove();
    throw new BrowserLaunchError(
      "Chromium started, but Playwright gave no browser for it.",
    );
  }
  browser.once("disconnected", profile.removeOnceEnded);
  // The empty tab that Chromium opens with its profile stays. Closing the last
  // page of a persistent context makes headed Chromium exit on Linux, even with
  // `channel: "chromium"`: https://github.com/microsoft/playwright/issues/44505
  // The callers open their own contexts, and closing the browser ends it all.
  return browser;
};
