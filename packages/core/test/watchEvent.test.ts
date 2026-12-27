import { describe, expect, vi } from "vitest";
import { PlaybackError } from "../src/errors.ts";
import { watchEvent } from "../src/watchEvent.ts";
import { EVENT, EVENT_STREAM, FRONT_PAGE } from "./support/eventFixtures.ts";
import type { FakeSite } from "./support/fakeSite.ts";
import { GENEROUS_LIMIT_MS } from "./support/limits.ts";
import { eventListPage, videoPage } from "./support/pages.ts";
import { test } from "./support/siteTest.ts";

const serveEventWith = (site: FakeSite, streamPage: string) => {
  site.serve(
    FRONT_PAGE,
    eventListPage([{ title: EVENT, links: [EVENT_STREAM] }]),
  );
  site.serve(EVENT_STREAM, streamPage);
};

test("watchEvent keeps the tab open while the video plays and ends when it is closed", async ({
  site,
}) => {
  serveEventWith(site, videoPage());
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

test("watchEvent reports the progress and that the video is playing", async ({
  site,
}) => {
  serveEventWith(site, videoPage());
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

test("watchEvent closes the tab and rejects when the video does not start", async ({
  site,
}) => {
  serveEventWith(
    site,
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
  const serveStalledPlayback = (site: FakeSite) => {
    serveEventWith(
      site,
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
  const serveStalledFullscreen = (site: FakeSite) => {
    serveEventWith(
      site,
      videoPage({
        script: `HTMLVideoElement.prototype.requestFullscreen = () => {
          fetch(${JSON.stringify(PENDING)});
          return new Promise(() => undefined);
        };`,
      }),
    );
    site.serve(PENDING, "");
  };

  const watchTab = (site: FakeSite) =>
    site.context.pages().find((tab) => tab.url() === EVENT_STREAM);

  /** A crash must end the session; report a hang instead of waiting for the test limit. */
  const orHang = (outcome: Promise<unknown>) =>
    Promise.race([
      outcome,
      new Promise((resolve) => setTimeout(() => resolve("hung"), 10_000)),
    ]);

  const watch = (site: FakeSite) => {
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

  test("ends normally when the user closes the tab while play() is pending", async ({
    site,
  }) => {
    serveStalledPlayback(site);
    const { outcome, playing } = watch(site);
    await site.whenRequested(PENDING);

    await watchTab(site)?.close();

    expect(await outcome).toBe("ended");
    expect(playing).not.toHaveBeenCalled();
  });

  test("rejects with PlaybackError when the tab crashes while play() is pending", async ({
    site,
  }) => {
    serveStalledPlayback(site);
    const { outcome } = watch(site);
    await site.whenRequested(PENDING);

    await watchTab(site)
      ?.goto(CRASH_URL)
      .catch(() => undefined);

    const failure = await orHang(outcome);
    expect(failure).toBeInstanceOf(PlaybackError);
    expect(failure).toHaveProperty("message", expect.stringMatching(/crash/i));
  });

  test("rejects with PlaybackError when the tab crashes while full screen is pending", async ({
    site,
  }) => {
    serveStalledFullscreen(site);
    const { outcome } = watch(site);
    await site.whenRequested(PENDING);

    await watchTab(site)
      ?.goto(CRASH_URL)
      .catch(() => undefined);

    const failure = await orHang(outcome);
    expect(failure).toBeInstanceOf(PlaybackError);
    expect(failure).toHaveProperty("message", expect.stringMatching(/crash/i));
  });

  test("tells that the video plays, without full screen, when full screen never settles", async ({
    site,
  }) => {
    serveStalledFullscreen(site);
    const playing = vi.fn();
    const outcome = watchEvent(site.context, EVENT, 720, {
      attemptTimeoutMs: GENEROUS_LIMIT_MS,
      fullscreenTimeoutMs: 200,
      onPlaying: playing,
    });
    await expect
      .poll(() => playing.mock.calls, { timeout: 15_000 })
      .toEqual([[{ fullscreen: false }]]);

    await watchTab(site)?.close();
    await outcome;
  });
});
