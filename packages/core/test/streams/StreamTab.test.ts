import type { Frame } from "playwright";
import { afterEach, expect, vi } from "vitest";
import { StreamTab, type AttemptOptions } from "../../src/streams/StreamTab.ts";
import type { FakeSite } from "../support/fakeSite.ts";
import {
  GATED_LIMIT_MS,
  GENEROUS_LIMIT_MS,
  REACTS_WITHIN_MS,
} from "../support/limits.ts";
import { gatedVideoPage, htmlPage, videoPage } from "../support/pages.ts";
import { test } from "../support/siteTest.ts";

const LINK_A = "http://stream-a.test/live";
const LINK_B = "http://stream-b.test/live";

afterEach(() => {
  vi.restoreAllMocks();
});

const openStreamTab = (
  site: FakeSite,
  overrides: Partial<AttemptOptions> = {},
) =>
  StreamTab.open(site.context, {
    minimumQuality: 720,
    referer: "http://www.rojadirecta.eu/",
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
    ...overrides,
  });

test("rejects a second attempt instead of returning the first video", async ({
  site,
}) => {
  site.serve(LINK_A, videoPage());
  site.serve(LINK_B, videoPage());
  const tab = await openStreamTab(site);
  await tab.findVideo(LINK_A);

  await expect(tab.findVideo(LINK_B)).rejects.toThrow("single attempt");
  expect(tab.page.url()).toBe(LINK_A);
});

test("ends the attempt at once when the user leaves, not at its time limit", async ({
  site,
}) => {
  site.hold(LINK_A, "");
  const userLeft = new AbortController();
  const tab = await openStreamTab(site, {
    attemptTimeoutMs: GATED_LIMIT_MS,
    userLeft: userLeft.signal,
  });
  const failure = tab.findVideo(LINK_A).then(
    () => undefined,
    (error: unknown) => error,
  );
  await site.whenRequested(LINK_A);

  userLeft.abort();

  expect(await failure).toEqual(new Error("the user left"));
});

test("rejects without opening the link when the user had already left", async ({
  site,
}) => {
  site.serve(LINK_A, videoPage());
  const userLeft = new AbortController();
  userLeft.abort();
  const tab = await openStreamTab(site, { userLeft: userLeft.signal });

  await expect(tab.findVideo(LINK_A)).rejects.toThrow("the user left");
  expect(site.requestedUrls).toEqual([]);
});

test("cancels the timer of the attempt when it ends", async ({ site }) => {
  // No other timer has this duration: Playwright creates timers of its own.
  const attemptTimeoutMs = 20_123;
  const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
  const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
  site.serve(LINK_A, videoPage());
  const tab = await openStreamTab(site, { attemptTimeoutMs });

  await tab.findVideo(LINK_A);

  const timers = setTimeoutSpy.mock.results.filter(
    (_, call) => setTimeoutSpy.mock.calls[call]?.[1] === attemptTimeoutMs,
  );
  expect(timers).toHaveLength(1);
  expect(clearTimeoutSpy.mock.calls.map(([timer]) => timer)).toContain(
    timers[0]?.value,
  );
});

declare global {
  interface Window {
    /** Set by the counting frame, read from the test. */
    searches: number;
  }
}

// An iframe without video that counts how many times it is searched for one.
const COUNTING_FRAME = "http://player.test/embed";
const countingFrame = htmlPage(
  "",
  `window.searches = 0;
  const original = document.querySelectorAll.bind(document);
  document.querySelectorAll = (selector) => {
    window.searches++;
    return original(selector);
  };`,
);

const searchesOf = async (frame: Frame | undefined) =>
  (await frame?.evaluate(() => window.searches)) ?? 0;

/** How many searches the frame gets in four rounds of its own clock. */
const searchesGrowth = (frame: Frame) =>
  frame.evaluate(async () => {
    const before = window.searches;
    for (let round = 0; round < 4; round++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return window.searches - before;
  });

test("stops searching the frames once the video is found", async ({ site }) => {
  const gate = "http://stream-a.test/gate";
  const gateHold = site.hold(gate, "");
  site.serve(
    LINK_A,
    gatedVideoPage(
      gate,
      `const frame = document.createElement("iframe");
      frame.src = ${JSON.stringify(COUNTING_FRAME)};
      document.body.append(frame);`,
    ),
  );
  site.serve(COUNTING_FRAME, countingFrame);
  const tab = await openStreamTab(site, { attemptTimeoutMs: GATED_LIMIT_MS });
  const found = tab.findVideo(LINK_A);
  const frame = () =>
    tab.page.frames().find((candidate) => candidate.url() === COUNTING_FRAME);
  // The frame is being searched, so a wait is pending when the video wins.
  await expect
    .poll(() => searchesOf(frame()), { timeout: REACTS_WITHIN_MS })
    .toBeGreaterThan(0);
  gateHold.release();
  await found;

  // A cancellation may take a moment to reach the frame.
  await expect
    .poll(() => searchesGrowth(frame()!), { timeout: REACTS_WITHIN_MS })
    .toBe(0);
});
