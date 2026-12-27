import type { Browser } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { PlaybackError } from "../src/errors.ts";
import { watchEvent } from "../src/watchEvent.ts";
import {
  EVENT,
  EVENT_STREAM,
  FRONT_PAGE,
  GENEROUS_LIMIT_MS,
} from "./support/eventFixtures.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "./support/fakeSite.ts";
import { eventListPage, videoPage } from "./support/pages.ts";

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

const serveEventWith = (streamPage: string) => {
  site.serve(
    FRONT_PAGE,
    eventListPage([{ title: EVENT, links: [EVENT_STREAM] }]),
  );
  site.serve(EVENT_STREAM, streamPage);
};

test("watchEvent keeps the tab open while the video plays and ends when it is closed", async () => {
  serveEventWith(videoPage());
  const playing = Promise.withResolvers<void>();
  let finished = false;

  const watching = watchEvent(site.context, EVENT, 720, {
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
    onPlaying: () => playing.resolve(),
  }).then(() => {
    finished = true;
  });
  await playing.promise;
  await new Promise((resolve) => setTimeout(resolve, 500));

  const [tab, ...others] = site.context.pages();
  expect(others).toEqual([]);
  expect(tab?.url()).toBe(EVENT_STREAM);
  expect(finished).toBe(false);

  await tab?.close();
  await watching;
  expect(finished).toBe(true);
});

test("watchEvent reports the progress and that the video is playing", async () => {
  serveEventWith(videoPage());
  const attempts: [number, number][] = [];
  const playing: boolean[] = [];

  const watching = watchEvent(site.context, EVENT, 720, {
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
    onAttempt: (index, total) => attempts.push([index, total]),
    onPlaying: ({ fullscreen }) => playing.push(fullscreen),
  });
  await expect.poll(() => playing.length, { timeout: 15_000 }).toBe(1);
  await site.context.pages()[0]?.close();
  await watching;

  expect(attempts).toEqual([[1, 1]]);
  expect(playing).toEqual([expect.any(Boolean)]);
});

test("watchEvent closes the tab and rejects when the video does not start", async () => {
  serveEventWith(
    videoPage({
      script:
        "HTMLMediaElement.prototype.play = () => new Promise(() => undefined);",
    }),
  );

  const failure = watchEvent(site.context, EVENT, 720, {
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
    playTimeoutMs: 200,
  });

  await expect(failure).rejects.toBeInstanceOf(PlaybackError);
  expect(site.context.pages()).toEqual([]);
});

describe("watchEvent while the video is starting", () => {
  const PENDING = "http://stream.test/pending";
  const CRASH_URL = "chrome://crash";

  // play() never settles, and tells the test when the tab got there.
  const serveStalledPlayback = () => {
    serveEventWith(
      videoPage({
        script: `HTMLMediaElement.prototype.play = () => {
          fetch(${JSON.stringify(PENDING)});
          return new Promise(() => undefined);
        };`,
      }),
    );
    site.serve(PENDING, "");
  };

  // Full screen never settles, and tells the test when the tab got there.
  const serveStalledFullscreen = () => {
    serveEventWith(
      videoPage({
        script: `HTMLVideoElement.prototype.requestFullscreen = () => {
          fetch(${JSON.stringify(PENDING)});
          return new Promise(() => undefined);
        };`,
      }),
    );
    site.serve(PENDING, "");
  };

  const watchTab = () =>
    site.context.pages().find((tab) => tab.url() === EVENT_STREAM);

  /** A crash must end the session; report a hang instead of waiting for the test limit. */
  const orHang = (outcome: Promise<unknown>) =>
    Promise.race([
      outcome,
      new Promise((resolve) => setTimeout(() => resolve("hung"), 10_000)),
    ]);

  const watch = () => {
    const playing = vi.fn();
    const outcome = watchEvent(site.context, EVENT, 720, {
      attemptTimeoutMs: GENEROUS_LIMIT_MS,
      // Beyond orHang, so that only the crash itself can end the session.
      playTimeoutMs: 20_000,
      fullscreenTimeoutMs: 20_000,
      onPlaying: playing,
    }).then(
      () => "ended" as const,
      (error: unknown) => error,
    );
    return { outcome, playing };
  };

  test("ends normally when the user closes the tab while play() is pending", async () => {
    serveStalledPlayback();
    const { outcome, playing } = watch();
    await site.whenRequested(PENDING);

    await watchTab()?.close();

    expect(await outcome).toBe("ended");
    expect(playing).not.toHaveBeenCalled();
  });

  test("rejects with PlaybackError when the tab crashes while play() is pending", async () => {
    serveStalledPlayback();
    const { outcome } = watch();
    await site.whenRequested(PENDING);

    await watchTab()
      ?.goto(CRASH_URL)
      .catch(() => undefined);

    const failure = await orHang(outcome);
    expect(failure).toBeInstanceOf(PlaybackError);
    expect(failure).toHaveProperty("message", expect.stringMatching(/crash/i));
  });

  test("rejects with PlaybackError when the tab crashes while full screen is pending", async () => {
    serveStalledFullscreen();
    const { outcome } = watch();
    await site.whenRequested(PENDING);

    await watchTab()
      ?.goto(CRASH_URL)
      .catch(() => undefined);

    const failure = await orHang(outcome);
    expect(failure).toBeInstanceOf(PlaybackError);
    expect(failure).toHaveProperty("message", expect.stringMatching(/crash/i));
  });

  test("tells that the video plays, without full screen, when full screen never settles", async () => {
    serveStalledFullscreen();
    const playing = vi.fn();
    const outcome = watchEvent(site.context, EVENT, 720, {
      attemptTimeoutMs: GENEROUS_LIMIT_MS,
      fullscreenTimeoutMs: 200,
      onPlaying: playing,
    });
    await expect
      .poll(() => playing.mock.calls, { timeout: 15_000 })
      .toEqual([[{ fullscreen: false }]]);

    await watchTab()?.close();
    await outcome;
  });
});
