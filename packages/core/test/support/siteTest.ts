import { test as base } from "vitest";
import { launchTestBrowser, openFakeSite } from "./fakeSite.ts";

/**
 * `test` with the fixtures every Chromium test needs:
 * - `browser`: one headless Chromium for the whole file.
 * - `site`: a fake site in a context of its own, closed when the test ends.
 */
export const test = base
  // Vitest reads the fixtures a function uses from its parameter, which must
  // be a destructuring pattern even when it uses none.
  // eslint-disable-next-line no-empty-pattern
  .extend("browser", { scope: "file" }, async ({}, { onCleanup }) => {
    const browser = await launchTestBrowser();
    onCleanup(() => browser.close());
    return browser;
  })
  .extend("site", async ({ browser }, { onCleanup }) => {
    const site = await openFakeSite(browser);
    onCleanup(() => site.close());
    return site;
  });
