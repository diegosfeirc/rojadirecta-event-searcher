import { chromium, type Browser } from "playwright";
import { launchError } from "./launchError.ts";
import { launchWithDoh } from "./launchWithDoh.ts";

export interface LaunchOptions {
  /** Run the browser without a window. */
  headless?: boolean;
  /**
   * DNS over HTTPS resolver, a URL like `https://1.1.1.1/dns-query`. It gets
   * every name that the browser looks up, so choose one you trust. Without it
   * the browser uses the DNS of the system.
   */
  dohResolver?: string | undefined;
}

/**
 * Launches Chromium. The caller owns the browser and must close it.
 * With a resolver it launches the full Chromium, not the headless shell, which
 * ignores DNS over HTTPS.
 * @throws BrowserLaunchError when Chromium does not start
 */
export const launchBrowser = async ({
  headless = true,
  dohResolver,
}: LaunchOptions = {}): Promise<Browser> => {
  if (dohResolver !== undefined) return launchWithDoh(dohResolver, headless);
  try {
    return await chromium.launch({ headless });
  } catch (error) {
    throw launchError(error);
  }
};
