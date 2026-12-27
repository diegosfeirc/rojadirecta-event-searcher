import type { ElementHandle } from "playwright";
import { expect, vi } from "vitest";
import { PlaybackError } from "../../src/errors.ts";
import type { FakeSite } from "../support/fakeSite.ts";
import { videoPage } from "../support/pages.ts";
import { test } from "../support/siteTest.ts";
import { StreamPlayer } from "../../src/playback/StreamPlayer.ts";

const STREAM = "http://stream.test/live";

const openStream = async (site: FakeSite, script = "") => {
  site.serve(STREAM, videoPage({ script }));
  const page = await site.context.newPage();
  await page.goto(STREAM);
  const video = (await page.locator("video").elementHandle()) as ElementHandle;
  return { page, video };
};

const stateOf = (video: ElementHandle) =>
  video.evaluate((element: HTMLVideoElement) => ({
    paused: element.paused,
    muted: element.muted,
  }));

test("unmutes the video and plays it", async ({ site }) => {
  const { page, video } = await openStream(site);

  await new StreamPlayer(page, video).play();

  expect(await stateOf(video)).toEqual({ paused: false, muted: false });
});

test("reports full screen when the page allows it", async ({ site }) => {
  const { page, video } = await openStream(
    site,
    "HTMLVideoElement.prototype.requestFullscreen = () => Promise.resolve();",
  );

  await expect(new StreamPlayer(page, video).play()).resolves.toEqual({
    fullscreen: true,
  });
});

test("keeps playing and reports no full screen when the page forbids it", async ({
  site,
}) => {
  const { page, video } = await openStream(
    site,
    `HTMLVideoElement.prototype.requestFullscreen =
       () => Promise.reject(new TypeError("Fullscreen is not allowed"));`,
  );

  await expect(new StreamPlayer(page, video).play()).resolves.toEqual({
    fullscreen: false,
  });
  expect((await stateOf(video)).paused).toBe(false);
});

test("reports no full screen when the request never settles", async ({
  site,
}) => {
  const { page, video } = await openStream(
    site,
    "HTMLVideoElement.prototype.requestFullscreen = () => new Promise(() => undefined);",
  );

  await expect(
    new StreamPlayer(page, video, { fullscreenTimeoutMs: 200 }).play(),
  ).resolves.toEqual({ fullscreen: false });
  expect((await stateOf(video)).paused).toBe(false);
});

test("rejects with PlaybackError, not a plain error, when the tab is already closed", async ({
  site,
}) => {
  const { page, video } = await openStream(site);
  await page.close();

  await expect(new StreamPlayer(page, video).play()).rejects.toBeInstanceOf(
    PlaybackError,
  );
});

test("rejects with PlaybackError when play() is rejected", async ({ site }) => {
  const { page, video } = await openStream(
    site,
    `HTMLMediaElement.prototype.play =
       () => Promise.reject(new DOMException("blocked", "NotAllowedError"));`,
  );

  const failure = new StreamPlayer(page, video).play();

  await expect(failure).rejects.toBeInstanceOf(PlaybackError);
  await expect(failure).rejects.toThrow(/NotAllowedError/);
});

test("rejects with PlaybackError when play() never settles", async ({
  site,
}) => {
  const { page, video } = await openStream(
    site,
    "HTMLMediaElement.prototype.play = () => new Promise(() => undefined);",
  );

  const failure = new StreamPlayer(page, video, { playTimeoutMs: 200 }).play();

  await expect(failure).rejects.toBeInstanceOf(PlaybackError);
  await expect(failure).rejects.toThrow(/within 200 ms/);
});

const stillPendingAfter = (ms: number, promise: Promise<unknown>) =>
  Promise.race([
    promise.then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(true), ms)),
  ]);

test("waitUntilClosed stays pending while the tab is open and ends when it closes", async ({
  site,
}) => {
  const { page, video } = await openStream(site);
  const closed = new StreamPlayer(page, video).waitUntilClosed();

  expect(await stillPendingAfter(300, closed)).toBe(true);
  await page.close();
  await expect(closed).resolves.toBeUndefined();
});

test("waitUntilClosed returns at once for a tab that is already closed", async ({
  site,
}) => {
  const { page, video } = await openStream(site);
  await page.close();

  await expect(
    new StreamPlayer(page, video).waitUntilClosed(),
  ).resolves.toBeUndefined();
});

test("waitUntilClosed rejects with PlaybackError when the tab crashes", async ({
  site,
}) => {
  const { page, video } = await openStream(site);
  const closed = new StreamPlayer(page, video).waitUntilClosed();

  void page.goto("chrome://crash").catch(() => undefined);

  await expect(closed).rejects.toBeInstanceOf(PlaybackError);
});

test("a crash that nobody waits for is not an unhandled rejection", async ({
  site,
}) => {
  const { page, video } = await openStream(site);
  const onUnhandled = vi.fn();
  process.on("unhandledRejection", onUnhandled);
  try {
    await new StreamPlayer(page, video).play();
    const crashed = page.waitForEvent("crash");
    void page.goto("chrome://crash").catch(() => undefined);
    await crashed;
    // Node reports unhandled rejections before the next turn of the event loop.
    await new Promise((resolve) => setImmediate(resolve));

    expect(onUnhandled).not.toHaveBeenCalled();
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
