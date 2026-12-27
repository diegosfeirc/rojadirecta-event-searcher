import { mkdtemp, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { BrowserLaunchError, describeFailure } from "../errors.ts";
import { launchError } from "./launchError.ts";

/**
 * Chromium has no launch flag for DNS over HTTPS (it ignores the ones that look
 * like it), but it reads the setting from the `Local State` file of the profile.
 * That file is internal to Chromium, so a Playwright upgrade can break this: the
 * DoH test in test/chromium/launchBrowser.test.ts is what warns about it.
 * The headless shell ignores it too, hence `channel: "chromium"`.
 */
const writeLocalState = (profile: string, dohResolver: string) =>
  writeFile(
    join(profile, "Local State"),
    JSON.stringify({
      dns_over_https: { mode: "secure", templates: dohResolver },
    }),
  );

/**
 * A profile folder that Chromium keeps its settings in. `remove` can be called
 * any number of times, from any of the places that end the browser.
 */
const createProfile = async (dohResolver: string) => {
  const directory = await mkdtemp(join(tmpdir(), "event-searcher-doh-"));
  const profile = {
    directory,
    remove: () => {
      process.off("exit", profile.remove);
      // Synchronous, because the `exit` event cannot wait for anything.
      rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    },
  };
  // Ctrl+C ends the process without closing the browser, and Playwright only
  // removes the profiles it created itself.
  process.once("exit", profile.remove);
  try {
    await writeLocalState(directory, dohResolver);
  } catch (error) {
    profile.remove();
    throw error;
  }
  return profile;
};

/**
 * Launches the full Chromium with its DNS over HTTPS in `secure` mode: it does
 * not fall back to the system DNS if the resolver fails.
 * The browser removes its temporary profile when it disconnects.
 * @throws BrowserLaunchError
 */
export const launchWithDoh = async (
  dohResolver: string,
  headless: boolean,
): Promise<Browser> => {
  let profile;
  try {
    profile = await createProfile(dohResolver);
  } catch (error) {
    throw new BrowserLaunchError(
      `The profile folder of the browser could not be created (${describeFailure(error)}).`,
      { cause: error },
    );
  }
  let browser: Browser | null = null;
  try {
    const context = await chromium.launchPersistentContext(profile.directory, {
      headless,
      channel: "chromium",
    });
    browser = context.browser();
    if (browser === null) {
      await context.close();
      throw new Error("Playwright gave no browser for the profile");
    }
    browser.once("disconnected", profile.remove);
    // The empty tab that Chromium opens with its profile. Callers open their
    // own contexts, and the context of the profile stays alive without it.
    await Promise.all(context.pages().map((page) => page.close()));
    return browser;
  } catch (error) {
    // Chromium may be running already: close it, or it would outlive the failure.
    await browser?.close().catch(() => undefined);
    profile.remove();
    throw launchError(error);
  }
};
