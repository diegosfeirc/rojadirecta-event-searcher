import type { Browser, Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { StreamNotFoundError } from "../errors.ts";
import {
  launchTestBrowser,
  openFakeSite,
  type FakeSite,
} from "../testing/fakeSite.ts";
import {
  framePage,
  htmlPage,
  lateVideoPage,
  popupScript,
  videoPage,
} from "../testing/pages.ts";
import {
  findVideoWithQuality,
  type FoundVideo,
  type StreamSearch,
} from "./videoUtils.ts";

const REFERER = "http://www.rojadirecta.eu/";
const LINK_A = "http://stream-a.test/live";
const LINK_B = "http://stream-b.test/live";
const ADS = "http://ads.test/popup";

let browser: Browser;
let site: FakeSite;
const unhandledRejections: unknown[] = [];
const recordRejection = (reason: unknown) => unhandledRejections.push(reason);

beforeAll(async () => {
  browser = await launchTestBrowser();
  process.on("unhandledRejection", recordRejection);
});
afterAll(async () => {
  process.off("unhandledRejection", recordRejection);
  await browser.close();
});
beforeEach(async () => {
  site = await openFakeSite(browser);
  site.serve(ADS, htmlPage("<p>ad</p>"));
  unhandledRejections.length = 0;
});
afterEach(async () => {
  await site.close();
  expect(site.unservedRequests).toEqual([]);
  expect(unhandledRejections).toEqual([]);
});

const search = (overrides: Partial<StreamSearch> = {}): StreamSearch => ({
  eventName: "Albany - Syracuse",
  minimumQuality: 720,
  referer: REFERER,
  attemptTimeoutMs: 800,
  ...overrides,
});

const find = (urls: string[], overrides: Partial<StreamSearch> = {}) =>
  findVideoWithQuality(site.context, urls, search(overrides));

const heightOf = (found: FoundVideo) =>
  found.video.evaluate((video: HTMLVideoElement) => video.videoHeight);

test("finds the video in the page of the link", async () => {
  site.serve(LINK_A, videoPage({ height: 720 }));

  const found = await find([LINK_A]);

  expect(found.page.url()).toBe(LINK_A);
  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  expect(site.context.pages()).toEqual([found.page]);
});

test("finds a video that is added to the page late", async () => {
  site.serve(LINK_A, lateVideoPage(300));

  const found = await find([LINK_A]);

  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

test("finds the video in an iframe of another origin", async () => {
  site.serve(LINK_A, framePage("http://player.test/embed"));
  site.serve("http://player.test/embed", videoPage());

  const found = await find([LINK_A]);

  expect(await found.video.ownerFrame()).not.toBe(found.page.mainFrame());
  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

test("finds the video in an iframe that is added late", async () => {
  site.serve(LINK_A, framePage("http://player.test/embed", 300));
  site.serve("http://player.test/embed", videoPage());

  const found = await find([LINK_A]);

  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

test("discards a 480p video and moves on to the next link", async () => {
  site.serve(LINK_A, videoPage({ height: 480 }));
  site.serve(LINK_B, videoPage({ height: 720 }));
  const progress: [number, number][] = [];

  const found = await find([LINK_A, LINK_B], {
    onAttempt: (index, total) => progress.push([index, total]),
  });

  expect(found.page.url()).toBe(LINK_B);
  expect(site.context.pages()).toEqual([found.page]);
  expect(progress).toEqual([
    [1, 2],
    [2, 2],
  ]);
});

test("accepts a video that reaches 720p after it loaded", async () => {
  site.serve(LINK_A, videoPage({ height: 480, upgradeTo: 720 }));

  const found = await find([LINK_A]);

  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

test("sends only the origin of the front page as referer", async () => {
  const referers: (string | undefined)[] = [];
  site.serveWith(LINK_A, async (route) => {
    referers.push((await route.request().headerValue("referer")) ?? undefined);
    await route.fulfill({ contentType: "text/html", body: videoPage() });
  });

  await find([LINK_A]);

  expect(referers).toEqual([REFERER]);
});

test("closes the popups of the site without interrupting the search", async () => {
  const popups: Page[] = [];
  site.context.on("page", (page) => popups.push(page));
  site.serve(LINK_A, videoPage({ height: 480, script: popupScript(ADS) }));
  site.serve(
    LINK_B,
    videoPage({
      height: 480,
      upgradeTo: 720,
      upgradeAfterMs: 300,
      script: popupScript(ADS),
    }),
  );

  const found = await find([LINK_A, LINK_B]);

  expect(found.page.url()).toBe(LINK_B);
  expect(site.context.pages()).toEqual([found.page]);
  const closed = popups.filter((page) => page.url() === ADS);
  expect(closed.length).toBeGreaterThan(0);
  expect(closed.every((page) => page.isClosed())).toBe(true);
});

test("closes a slow popup that answers between two attempts", async () => {
  const slowAd = "http://ads.test/slow";
  const response = site.hold(slowAd, "<p>ad</p>");
  site.serve(LINK_A, videoPage({ height: 480, script: popupScript(slowAd) }));
  site.serve(
    LINK_B,
    videoPage({ height: 480, upgradeTo: 720, upgradeAfterMs: 500 }),
  );

  const found = await find([LINK_A, LINK_B], {
    onAttempt: (index) => {
      if (index === 2) response.release();
    },
  });

  expect(found.page.url()).toBe(LINK_B);
  expect(site.context.pages()).toEqual([found.page]);
});

test("is not interrupted by an iframe that unmounts", async () => {
  site.serve("http://ads.test/frame", htmlPage("<p>ad</p>"));
  site.serve(
    LINK_A,
    videoPage({
      height: 480,
      upgradeTo: 720,
      upgradeAfterMs: 600,
      script: `
        const ad = document.createElement("iframe");
        ad.src = "http://ads.test/frame";
        document.body.append(ad);
        setTimeout(() => ad.remove(), 200);`,
    }),
  );

  const found = await find([LINK_A]);

  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

test("gives up on a link that does not answer and tries the next one", async () => {
  site.hold(LINK_A, "");
  site.serve(LINK_B, videoPage());

  const found = await find([LINK_A, LINK_B], { attemptTimeoutMs: 500 });

  expect(found.page.url()).toBe(LINK_B);
  expect(site.context.pages()).toEqual([found.page]);
  // Let a late rejection of the abandoned link show up before the checks in afterEach.
  await new Promise((resolve) => setTimeout(resolve, 200));
});

test("reports every link that failed in a StreamNotFoundError", async () => {
  site.hold(LINK_A, "");
  site.serve(LINK_B, videoPage({ height: 480 }));
  const unreachable = "http://stream-c.test/live";
  site.serveWith(unreachable, (route) => route.abort("connectionrefused"));

  const failure = await find([LINK_A, LINK_B, unreachable], {
    attemptTimeoutMs: 400,
  }).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(StreamNotFoundError);
  const { attempts, eventName, minimumQuality } =
    failure as StreamNotFoundError;
  expect({ eventName, minimumQuality }).toEqual({
    eventName: "Albany - Syracuse",
    minimumQuality: 720,
  });
  expect(attempts.map((attempt) => attempt.url)).toEqual([
    LINK_A,
    LINK_B,
    unreachable,
  ]);
  expect(attempts[0]?.reason).toMatch(/no 720p video within 400 ms/);
  expect(attempts[1]?.reason).toMatch(/no 720p video within 400 ms/);
  expect(attempts[2]?.reason).toMatch(/ERR_CONNECTION_REFUSED/);
  expect(site.context.pages()).toEqual([]);
});

test("stops closing new tabs once the search is over", async () => {
  site.serve(LINK_A, videoPage());

  await find([LINK_A]);
  const later = await site.context.newPage();
  await new Promise((resolve) => setTimeout(resolve, 200));

  expect(later.isClosed()).toBe(false);
});

test("rethrows instead of moving on when the browser is closed", async () => {
  const requested = Promise.withResolvers<void>();
  site.serveWith(LINK_A, async () => {
    requested.resolve();
    await new Promise(() => undefined);
  });
  void requested.promise.then(() => site.context.close());

  const failure = find([LINK_A, LINK_B], { attemptTimeoutMs: 5_000 });

  await expect(failure).rejects.toThrow("The browser was closed");
  await expect(failure).rejects.not.toBeInstanceOf(StreamNotFoundError);
});
