import { rmSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BrowserLaunchError } from "../../src/errors.ts";
import { launchBrowser } from "../../src/chromium/launchBrowser.ts";
import { startFakeResolver } from "../support/fakeResolver.ts";

// Spied by name, so a test can make one removal of a profile fail.
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, rmSync: vi.fn(actual.rmSync) };
});

/** Browsers and servers of the test, closed when it ends. */
const cleanups: (() => Promise<void>)[] = [];
let scratch: string;

const PROFILE_PREFIX = "event-searcher-doh-";

beforeEach(async () => {
  // A folder of its own, so the profiles of this test are the only ones in it,
  // whatever else is running on the machine.
  scratch = await mkdtemp(join(tmpdir(), "launch-browser-test-"));
  for (const name of ["TMPDIR", "TMP", "TEMP"]) vi.stubEnv(name, scratch);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.allSettled(cleanups.splice(0).map((cleanup) => cleanup()));
  vi.unstubAllEnvs();
  await rm(scratch, { recursive: true, force: true });
});

const profilesLeft = async () =>
  (await readdir(scratch)).filter((name) => name.startsWith(PROFILE_PREFIX));

/** Launches a headless browser that the test closes if it did not already. */
const launch = async (dohResolver?: string): Promise<Browser> => {
  const browser = await launchBrowser({ headless: true, dohResolver });
  cleanups.push(() => browser.close());
  return browser;
};

/** A fake resolver that the test closes when it ends. */
const listenAsResolver = async () => {
  const resolver = await startFakeResolver();
  cleanups.push(resolver.close);
  return resolver;
};

/** The exit listeners that a launch added, which a real exit would run. */
const exitListenersAddedBy = async (launching: () => Promise<Browser>) => {
  const before = process.listeners("exit");
  const browser = await launching();
  return {
    browser,
    before,
    added: process.listeners("exit").filter((l) => !before.includes(l)),
  };
};

test("launches a browser that the caller must close", async () => {
  const browser = await launchBrowser({ headless: true });

  expect(browser.isConnected()).toBe(true);
  await browser.close();
});

test("rejects with BrowserLaunchError and a hint when Chromium is missing", async () => {
  const cause = new Error("Executable doesn't exist at /nowhere/chrome");
  vi.spyOn(chromium, "launch").mockRejectedValue(cause);

  const failure = launchBrowser();

  await expect(failure).rejects.toBeInstanceOf(BrowserLaunchError);
  await expect(failure).rejects.toMatchObject({
    cause,
    message: expect.stringContaining("playwright install chromium") as unknown,
  });
});

test("asks the given resolver for the names that the pages use", async () => {
  const resolver = await listenAsResolver();
  const browser = await launch(resolver.url);
  const page = await (await browser.newContext()).newPage();

  // `.test` never exists, so the browser can only learn it from the resolver.
  // Waiting for the connection, not for the failure: that one always happens.
  const navigation = page
    .goto("http://event-site.test/")
    .catch(() => undefined);
  await resolver.connected;
  await browser.close();
  await navigation;
});

test("sets the secure mode, so a failing resolver never falls back to the system DNS", async () => {
  const resolver = await listenAsResolver();
  await launch(resolver.url);
  const [profile] = await profilesLeft();

  const localState = JSON.parse(
    await readFile(join(scratch, profile ?? "", "Local State"), "utf8"),
  ) as unknown;

  expect(localState).toMatchObject({
    dns_over_https: { mode: "secure", templates: resolver.url },
  });
});

test("keeps a browser with DoH that is connected and can open contexts", async () => {
  const resolver = await listenAsResolver();
  const browser = await launch(resolver.url);

  expect(browser.isConnected()).toBe(true);
  const context = await browser.newContext();
  await expect(context.newPage()).resolves.toBeDefined();
});

test("removes the profile of a DoH browser when it closes", async () => {
  const resolver = await listenAsResolver();
  const browser = await launch(resolver.url);
  expect(await profilesLeft()).toHaveLength(1);

  const disconnected = new Promise((resolve) =>
    browser.once("disconnected", resolve),
  );
  await browser.close();
  await disconnected;

  expect(await profilesLeft()).toEqual([]);
});

test("removes the profile when the process exits before the browser closes", async () => {
  const resolver = await listenAsResolver();
  const { browser, before, added } = await exitListenersAddedBy(() =>
    launch(resolver.url),
  );
  expect(await profilesLeft()).toHaveLength(1);

  // What the process does on Ctrl+C: it does not wait for the browser.
  // Playwright adds its own listener too, to kill the browser.
  for (const listener of added) listener(0);

  expect(await profilesLeft()).toEqual([]);
  // The browser closing afterwards has nothing left to remove.
  await browser.close();
  await expect.poll(() => process.listeners("exit")).toEqual(before);
});

test("leaves no exit listener behind after several launches", async () => {
  const resolver = await listenAsResolver();
  const before = process.listenerCount("exit");

  for (let launches = 0; launches < 3; launches++) {
    const browser = await launch(resolver.url);
    await browser.close();
  }

  await expect.poll(() => process.listenerCount("exit")).toBe(before);
});

test("removes the profile when the launch fails, with the install hint", async () => {
  const cause = new Error("Executable doesn't exist");
  vi.spyOn(chromium, "launchPersistentContext").mockRejectedValue(cause);

  const failure = launchBrowser({ dohResolver: "https://1.1.1.1/dns-query" });

  await expect(failure).rejects.toBeInstanceOf(BrowserLaunchError);
  await expect(failure).rejects.toMatchObject({
    cause,
    message: expect.stringContaining("playwright install chromium") as unknown,
  });
  expect(await profilesLeft()).toEqual([]);
});

test("closes the browser and removes the profile when Playwright gives no browser", async () => {
  const launchPersistentContext =
    chromium.launchPersistentContext.bind(chromium);
  let started: Browser | null = null;
  vi.spyOn(chromium, "launchPersistentContext").mockImplementation(
    async (...args) => {
      const context = await launchPersistentContext(...args);
      started = context.browser();
      cleanups.push(() => started?.close() ?? Promise.resolve());
      vi.spyOn(context, "browser").mockReturnValue(null);
      return context;
    },
  );

  await expect(
    launchBrowser({ dohResolver: "https://1.1.1.1/dns-query" }),
  ).rejects.toBeInstanceOf(BrowserLaunchError);

  const browser = started as Browser | null;
  expect(browser).not.toBeNull();
  expect(browser?.isConnected()).toBe(false);
  expect(await profilesLeft()).toEqual([]);
});

test("keeps the launch error when the profile cannot be removed, and removes it at exit", async () => {
  const cause = new Error("Executable doesn't exist");
  vi.spyOn(chromium, "launchPersistentContext").mockRejectedValue(cause);
  vi.mocked(rmSync).mockImplementationOnce(() => {
    throw new Error("EBUSY: resource busy");
  });
  const before = process.listeners("exit");

  const failure = launchBrowser({ dohResolver: "https://1.1.1.1/dns-query" });

  await expect(failure).rejects.toMatchObject({
    name: "BrowserLaunchError",
    cause,
  });
  // Still there to try again when the process exits.
  const added = process.listeners("exit").filter((l) => !before.includes(l));
  expect(added).toHaveLength(1);
  expect(await profilesLeft()).toHaveLength(1);
  added[0]?.(0);
  expect(await profilesLeft()).toEqual([]);
  expect(process.listeners("exit")).toEqual(before);
});

test("does not throw when the profile cannot be removed as the browser closes", async () => {
  const resolver = await listenAsResolver();
  const { browser, added } = await exitListenersAddedBy(() =>
    launch(resolver.url),
  );
  vi.mocked(rmSync).mockImplementationOnce(() => {
    throw new Error("EBUSY: resource busy");
  });

  // A listener that threw would be an unhandled error and fail the run.
  const disconnected = new Promise((resolve) =>
    browser.once("disconnected", resolve),
  );
  await browser.close();
  await disconnected;

  expect(await profilesLeft()).toHaveLength(1);
  for (const listener of added) listener(0);
  expect(await profilesLeft()).toEqual([]);
});

test("does not advise installing Chromium when the profile cannot be created", async () => {
  vi.stubEnv("TMPDIR", join(scratch, "does-not-exist"));
  vi.stubEnv("TMP", join(scratch, "does-not-exist"));
  vi.stubEnv("TEMP", join(scratch, "does-not-exist"));
  const launchPersistentContext = vi.spyOn(chromium, "launchPersistentContext");

  const failure = launchBrowser({ dohResolver: "https://1.1.1.1/dns-query" });

  await expect(failure).rejects.toBeInstanceOf(BrowserLaunchError);
  await expect(failure).rejects.toMatchObject({
    message: expect.not.stringContaining("playwright install") as unknown,
  });
  expect(launchPersistentContext).not.toHaveBeenCalled();
});
