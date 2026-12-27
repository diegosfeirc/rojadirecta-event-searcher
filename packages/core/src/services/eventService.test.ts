import type { Browser } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import {
  EventNotFoundError,
  SourceUnavailableError,
  PlaybackError,
  StreamNotFoundError,
} from "../errors.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "../testing/fakeSite.ts";
import { eventListPage, htmlPage, videoPage } from "../testing/pages.ts";
import { searchAndFindVideo, watchEvent } from "./eventService.ts";

const FRONT_PAGE = "http://www.rojadirecta.eu/";
const EVENT = "Albany - Syracuse";
const OTHER_STREAM = "http://other.test/live";
const EVENT_STREAM = "http://stream.test/live";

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
  searchAndFindVideo(site.context, EVENT, 720, { attemptTimeoutMs: 800 });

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
  site.serve(EVENT_STREAM, videoPage({ height: 480 }));

  const failure = search();

  await expect(failure).rejects.toBeInstanceOf(StreamNotFoundError);
  await expect(failure).rejects.toMatchObject({
    eventName: EVENT,
    minimumQuality: 720,
    attempts: [{ url: EVENT_STREAM }],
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
    attemptTimeoutMs: 800,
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
    attemptTimeoutMs: 800,
    onAttempt: (index, total) => attempts.push([index, total]),
    onPlaying: ({ fullscreen }) => playing.push(fullscreen),
  });
  await expect.poll(() => playing.length).toBe(1);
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
    attemptTimeoutMs: 800,
    playTimeoutMs: 200,
  });

  await expect(failure).rejects.toBeInstanceOf(PlaybackError);
  expect(site.context.pages()).toEqual([]);
});
