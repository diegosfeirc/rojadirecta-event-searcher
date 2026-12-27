import type { Browser, ElementHandle } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { PlaybackError } from "../../src/errors.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "../support/fakeSite.ts";
import { videoPage } from "../support/pages.ts";
import { StreamPlayer } from "../../src/playback/StreamPlayer.ts";

const STREAM = "http://stream.test/live";

let browser: Browser;
let site: FakeSite;

beforeAll(async () => {
  browser = await launchTestBrowser();
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  site = await openFakeSite(browser);
});
afterEach(async () => {
  await site.close();
});

const openStream = async (script = "") => {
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

test("unmutes the video and plays it", async () => {
  const { page, video } = await openStream();

  await new StreamPlayer(page, video).play();

  expect(await stateOf(video)).toEqual({ paused: false, muted: false });
});

test("reports full screen when the page allows it", async () => {
  const { page, video } = await openStream(
    "HTMLVideoElement.prototype.requestFullscreen = () => Promise.resolve();",
  );

  await expect(new StreamPlayer(page, video).play()).resolves.toEqual({
    fullscreen: true,
  });
});

test("keeps playing and reports no full screen when the page forbids it", async () => {
  const { page, video } = await openStream(
    `HTMLVideoElement.prototype.requestFullscreen =
       () => Promise.reject(new TypeError("Fullscreen is not allowed"));`,
  );

  await expect(new StreamPlayer(page, video).play()).resolves.toEqual({
    fullscreen: false,
  });
  expect((await stateOf(video)).paused).toBe(false);
});

test("reports no full screen when the request never settles", async () => {
  const { page, video } = await openStream(
    "HTMLVideoElement.prototype.requestFullscreen = () => new Promise(() => undefined);",
  );

  await expect(
    new StreamPlayer(page, video, { fullscreenTimeoutMs: 200 }).play(),
  ).resolves.toEqual({ fullscreen: false });
  expect((await stateOf(video)).paused).toBe(false);
});

test("rejects with PlaybackError, not a plain error, when the tab is already closed", async () => {
  const { page, video } = await openStream();
  await page.close();

  await expect(new StreamPlayer(page, video).play()).rejects.toBeInstanceOf(
    PlaybackError,
  );
});

test("rejects with PlaybackError when play() is rejected", async () => {
  const { page, video } = await openStream(
    `HTMLMediaElement.prototype.play =
       () => Promise.reject(new DOMException("blocked", "NotAllowedError"));`,
  );

  const failure = new StreamPlayer(page, video).play();

  await expect(failure).rejects.toBeInstanceOf(PlaybackError);
  await expect(failure).rejects.toThrow(/NotAllowedError/);
});

test("rejects with PlaybackError when play() never settles", async () => {
  const { page, video } = await openStream(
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

test("waitUntilClosed stays pending while the tab is open and ends when it closes", async () => {
  const { page, video } = await openStream();
  const closed = new StreamPlayer(page, video).waitUntilClosed();

  expect(await stillPendingAfter(300, closed)).toBe(true);
  await page.close();
  await expect(closed).resolves.toBeUndefined();
});

test("waitUntilClosed returns at once for a tab that is already closed", async () => {
  const { page, video } = await openStream();
  await page.close();

  await expect(
    new StreamPlayer(page, video).waitUntilClosed(),
  ).resolves.toBeUndefined();
});

test("waitUntilClosed rejects with PlaybackError when the tab crashes", async () => {
  const { page, video } = await openStream();
  const closed = new StreamPlayer(page, video).waitUntilClosed();

  void page.goto("chrome://crash").catch(() => undefined);

  await expect(closed).rejects.toBeInstanceOf(PlaybackError);
});
