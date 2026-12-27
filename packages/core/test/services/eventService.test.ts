import type { Browser, Page } from "playwright";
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
import {
  BrowserClosedError,
  EventNotFoundError,
  SourceUnavailableError,
  PlaybackError,
  StreamNotFoundError,
} from "../../src/errors.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "../support/fakeSite.ts";
import {
  eventListPage,
  gatedVideoPage,
  htmlPage,
  videoPage,
} from "../support/pages.ts";
import {
  searchAndFindVideo,
  watchEvent,
} from "../../src/services/eventService.ts";
import type { FoundVideo } from "../../src/utils/videoUtils.ts";

const FRONT_PAGE = "http://www.rojadirecta.eu/";
const EVENT = "Albany - Syracuse";
const OTHER_STREAM = "http://other.test/live";
const EVENT_STREAM = "http://stream.test/live";
// Generous, because success returns early.
const GENEROUS_LIMIT_MS = 5_000;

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

const search = () =>
  searchAndFindVideo(site.context, EVENT, 720, {
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
  });

test("plays the requested event, not the first one, using only its links", async () => {
  site.serve(
    FRONT_PAGE,
    eventListPage([
      { title: "Other - Team", channels: [EVENT], links: [OTHER_STREAM] },
      { title: EVENT, links: [EVENT_STREAM] },
    ]),
  );
  site.serve(OTHER_STREAM, videoPage());
  site.serve(EVENT_STREAM, videoPage());

  const found = await search();

  expect(found.page.url()).toBe(EVENT_STREAM);
  expect(site.unservedRequests).toEqual([]);
});

test("leaves only the winning tab open", async () => {
  site.serve(
    FRONT_PAGE,
    eventListPage([{ title: EVENT, links: [EVENT_STREAM] }]),
  );
  site.serve(EVENT_STREAM, videoPage());

  const found = await search();

  expect(site.context.pages()).toEqual([found.page]);
});

test("rejects with SourceUnavailableError when the site cannot be reached", async () => {
  site.serveWith(FRONT_PAGE, (route) => route.abort("connectionreset"));

  const failure = search();

  await expect(failure).rejects.toBeInstanceOf(SourceUnavailableError);
  await expect(failure).rejects.toMatchObject({ url: FRONT_PAGE });
  expect(site.context.pages()).toEqual([]);
});

test("rejects with SourceUnavailableError when the page has no events", async () => {
  site.serve(FRONT_PAGE, htmlPage("<p>Blocked by your provider</p>"));

  await expect(search()).rejects.toBeInstanceOf(SourceUnavailableError);
  expect(site.context.pages()).toEqual([]);
});

test("rejects with EventNotFoundError when no event matches", async () => {
  site.serve(
    FRONT_PAGE,
    eventListPage([{ title: "Other - Team", links: [OTHER_STREAM] }]),
  );

  await expect(search()).rejects.toBeInstanceOf(EventNotFoundError);
  expect(site.context.pages()).toEqual([]);
});

test("rejects with StreamNotFoundError when no link has a suitable video", async () => {
  site.serve(
    FRONT_PAGE,
    eventListPage([{ title: EVENT, links: [EVENT_STREAM] }]),
  );
  // Refused at once: a link that must fail needs no time limit to do so.
  site.serveWith(EVENT_STREAM, (route) => route.abort("connectionrefused"));

  const failure = search();

  await expect(failure).rejects.toBeInstanceOf(StreamNotFoundError);
  await expect(failure).rejects.toMatchObject({
    eventName: EVENT,
    minimumQuality: 720,
    attempts: [
      {
        url: EVENT_STREAM,
        reason: expect.stringContaining("ERR_CONNECTION_REFUSED") as unknown,
      },
    ],
  });
  expect(site.context.pages()).toEqual([]);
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

describe("when the user closes the window or the browser", () => {
  const LINK_A = "http://stream-a.test/live";
  const LINK_B = "http://stream-b.test/live";
  const ADS = "http://ads.test/popup";

  // Link A never answers, so the search stays on it until the test acts.
  const startSearchOnHungLink = async () => {
    site.serve(
      FRONT_PAGE,
      eventListPage([{ title: EVENT, links: [LINK_A, LINK_B] }]),
    );
    site.hold(LINK_A, "");
    site.serve(LINK_B, videoPage());
    const attempts: number[] = [];
    const search = searchAndFindVideo(site.context, EVENT, 720, {
      attemptTimeoutMs: GENEROUS_LIMIT_MS,
      onAttempt: (index) => attempts.push(index),
    });
    const outcome = search.then(
      (found) => found,
      (error: unknown) => error,
    );
    await site.whenRequested(LINK_A);
    const tabs = site.context.pages();
    const linkTab = tabs.find((tab) => tab.url() !== FRONT_PAGE);
    const resultsTab = tabs.find((tab) => tab.url() === FRONT_PAGE);
    return { attempts, outcome, linkTab, resultsTab };
  };

  test("ends the search without opening more tabs when the results tab is closed", async () => {
    const { attempts, outcome, resultsTab } = await startSearchOnHungLink();

    await resultsTab?.close();

    expect(await outcome).toBeInstanceOf(BrowserClosedError);
    expect(attempts).toEqual([1]);
    expect(site.context.pages()).toEqual([]);
    expect(site.requestedUrls).not.toContain(LINK_B);
  });

  test("ends the search when the tab of the link closes before the results tab", async () => {
    const { attempts, outcome, linkTab, resultsTab } =
      await startSearchOnHungLink();

    await Promise.all([linkTab?.close(), resultsTab?.close()]);

    expect(await outcome).toBeInstanceOf(BrowserClosedError);
    expect(attempts).toEqual([1]);
    expect(site.context.pages()).toEqual([]);
    expect(site.requestedUrls).not.toContain(LINK_B);
  });

  test("ends the search when the browser is closed", async () => {
    const { attempts, outcome } = await startSearchOnHungLink();

    await site.context.close();

    expect(await outcome).toBeInstanceOf(BrowserClosedError);
    expect(attempts).toEqual([1]);
  });

  test("moves on to the next link when only the tab of a link is closed", async () => {
    const { attempts, outcome, linkTab } = await startSearchOnHungLink();

    await linkTab?.close();

    expect(await outcome).toMatchObject({
      video: expect.anything() as unknown,
    });
    expect(attempts).toEqual([1, 2]);
  });

  test("rejects with BrowserClosedError when the browser is already closed", async () => {
    await site.context.close();

    await expect(search()).rejects.toBeInstanceOf(BrowserClosedError);
  });

  test("rejects with BrowserClosedError, not SourceUnavailableError, when the tab is closed while the front page loads", async () => {
    site.hold(FRONT_PAGE, "");
    const failure = search().then(
      () => undefined,
      (error: unknown) => error,
    );
    await site.whenRequested(FRONT_PAGE);

    await site.context.pages()[0]?.close();

    expect(await failure).toBeInstanceOf(BrowserClosedError);
  });

  test("closes the popups of the front page too", async () => {
    const gate = "http://stream-a.test/gate";
    const linkGate = site.hold(gate, "");
    // A blocking script keeps the front page loading until its popup is open.
    const slowScript = "http://front.test/slow.js";
    const frontGate = site.hold(slowScript, "");
    site.serve(ADS, htmlPage("<p>ad</p>"));
    site.serve(
      FRONT_PAGE,
      eventListPage(
        [{ title: EVENT, links: [LINK_A] }],
        `window.open(${JSON.stringify(ADS)});
         document.write('<script src="${slowScript}"><\\/script>');`,
      ),
    );
    site.serve(LINK_A, gatedVideoPage(gate));
    const created: Page[] = [];
    site.context.on("page", (page) => created.push(page));
    const outcome = searchAndFindVideo(site.context, EVENT, 720, {
      attemptTimeoutMs: GENEROUS_LIMIT_MS,
    }).then(
      (found) => found,
      (error: unknown) => error,
    );

    // The front page and its popup are open before the front page finishes loading.
    await expect.poll(() => created.length, { timeout: 15_000 }).toBe(2);
    frontGate.release();
    // The link opens too, and then the popup must close while the search runs.
    await expect.poll(() => created.length, { timeout: 15_000 }).toBe(3);
    await expect
      .poll(() => site.context.pages().length, { timeout: 15_000 })
      .toBe(2);
    linkGate.release();

    const winner = (await outcome) as FoundVideo;
    expect(site.context.pages()).toEqual([winner.page]);
  });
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
