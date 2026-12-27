import { chromium } from "playwright";
import { afterEach, expect, test, vi } from "vitest";
import { BrowserLaunchError } from "../../src/errors.ts";
import { initializeBrowser } from "../../src/utils/browserUtils.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

test("launches a browser that the caller must close", async () => {
  const browser = await initializeBrowser(true);

  expect(browser.isConnected()).toBe(true);
  await browser.close();
});

test("rejects with BrowserLaunchError and a hint when Chromium is missing", async () => {
  const cause = new Error("Executable doesn't exist at /nowhere/chrome");
  vi.spyOn(chromium, "launch").mockRejectedValue(cause);

  const failure = initializeBrowser();

  await expect(failure).rejects.toBeInstanceOf(BrowserLaunchError);
  await expect(failure).rejects.toMatchObject({
    cause,
    message: expect.stringContaining("playwright install chromium") as unknown,
  });
});
