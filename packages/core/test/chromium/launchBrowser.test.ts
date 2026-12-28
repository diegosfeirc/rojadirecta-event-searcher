import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BrowserLaunchError } from "../../src/errors.ts";
import { launchBrowser } from "../../src/chromium/launchBrowser.ts";
import { startFakeResolver } from "../support/fakeResolver.ts";
import { REACTS_WITHIN_MS } from "../support/limits.ts";

/** While `under` is a folder, nothing inside it can be removed with rmSync. */
const refusal = vi.hoisted(() => ({
  under: undefined as string | undefined,
  count: 0,
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const rmSync: typeof actual.rmSync = (path, options) => {
    if (refusal.under && String(path).startsWith(refusal.under)) {
      refusal.count++;
      throw new Error("EBUSY: resource busy");
    }
    actual.rmSync(path, options);
  };
  return { ...actual, rmSync };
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
  refusal.under = undefined;
  refusal.count = 0;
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

/** Exit listeners added since `before`. Those of earlier tests may still be leaving. */
const exitListenersSince = (before: NodeJS.ExitListener[]) =>
  process.listeners("exit").filter((listener) => !before.includes(listener));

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
  // The initial tab: without it Chromium exits on Linux when it has a window.
  expect(browser.contexts().flatMap((context) => context.pages())).toHaveLength(
    1,
  );
  const context = await browser.newContext();
  await expect(context.newPage()).resolves.toBeDefined();
});

test("removes the profile of a DoH browser after it closes", async () => {
  const resolver = await listenAsResolver();
  const browser = await launch(resolver.url);
  expect(await profilesLeft()).toHaveLength(1);

  // Chromium has ended once this resolves, so a profile that it wrote again
  // after an early removal would stay.
  await browser.close();

  await expect.poll(profilesLeft, { timeout: REACTS_WITHIN_MS }).toEqual([]);
});

test.each([
  ["the process exits", "process.exit()"],
  ["the user presses Ctrl+C", 'process.kill(process.pid, "SIGINT")'],
])("removes the profile when %s with the browser open", async (_, leave) => {
  const resolver = await listenAsResolver();
  const module = new URL(
    "../../src/chromium/launchBrowser.ts",
    import.meta.url,
  );
  const script = `
    import { readdirSync } from "node:fs";
    import { launchBrowser } from ${JSON.stringify(module.href)};
    await launchBrowser({ dohResolver: ${JSON.stringify(resolver.url)} });
    console.log(readdirSync(${JSON.stringify(scratch)}).join());
    ${leave};
  `;

  const output = await new Promise((resolve) =>
    execFile(
      process.execPath,
      ["--input-type=module", "--eval", script],
      (_error, stdout) => resolve(stdout),
    ),
  );

  expect(output).toContain(PROFILE_PREFIX);
  expect(await profilesLeft()).toEqual([]);
});

test("leaves no exit listener behind after several launches", async () => {
  const resolver = await listenAsResolver();
  const before = process.listeners("exit");

  for (let launches = 0; launches < 3; launches++) {
    const browser = await launch(resolver.url);
    await browser.close();
  }

  await expect
    .poll(() => exitListenersSince(before), { timeout: REACTS_WITHIN_MS })
    .toEqual([]);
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
  const before = process.listeners("exit");
  refusal.under = scratch;

  const failure = launchBrowser({ dohResolver: "https://1.1.1.1/dns-query" });

  await expect(failure).rejects.toMatchObject({
    name: "BrowserLaunchError",
    cause,
  });
  expect(await profilesLeft()).toHaveLength(1);

  refusal.under = undefined;
  for (const listener of exitListenersSince(before)) listener(0);
  expect(await profilesLeft()).toEqual([]);
  expect(exitListenersSince(before)).toEqual([]);
});

test("does not throw when the profile cannot be removed after the browser closes", async () => {
  const resolver = await listenAsResolver();
  const before = process.listeners("exit");
  const browser = await launch(resolver.url);
  refusal.under = scratch;

  // A removal that threw would be an unhandled error and fail the run.
  await browser.close();
  await expect
    .poll(() => refusal.count, { timeout: REACTS_WITHIN_MS })
    .toBeGreaterThan(0);
  expect(await profilesLeft()).toHaveLength(1);

  refusal.under = undefined;
  for (const listener of exitListenersSince(before)) listener(0);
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
