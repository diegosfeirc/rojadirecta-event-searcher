import type { Page } from "playwright";
import { afterAll, beforeAll, expect } from "vitest";
import { BrowserClosedError, StreamNotFoundError } from "../../src/errors.ts";
import type { FakeSite } from "../support/fakeSite.ts";
import {
  GATED_LIMIT_MS,
  GENEROUS_LIMIT_MS,
  REACTS_WITHIN_MS,
} from "../support/limits.ts";
import {
  framePage,
  gatedVideoPage,
  htmlPage,
  lateVideoPage,
  popupScript,
  videoPage,
} from "../support/pages.ts";
import { test } from "../support/siteTest.ts";
import {
  StreamFinder,
  type FoundVideo,
  type StreamSearch,
} from "../../src/streams/StreamFinder.ts";

const REFERER = "http://www.rojadirecta.eu/";
const LINK_A = "http://stream-a.test/live";
const LINK_B = "http://stream-b.test/live";
const ADS = "http://ads.test/popup";

// A short limit is only for links that must fail, and only when nothing after
// them has to succeed within it.
const SHORT_LIMIT_MS = 400;

const unhandledRejections: unknown[] = [];
const recordRejection = (reason: unknown) => unhandledRejections.push(reason);

beforeAll(() => {
  process.on("unhandledRejection", recordRejection);
});
afterAll(() => {
  process.off("unhandledRejection", recordRejection);
});

/** Runs concurrently with the other tests, each in a context of its own. */
const concurrentTest = (name: string, run: (site: FakeSite) => Promise<void>) =>
  test.concurrent(name, async ({ site }) => {
    site.serve(ADS, htmlPage("<p>ad</p>"));
    try {
      await run(site);
    } finally {
      // Closed before the checks, so that whatever its closing causes counts.
      // The fixture closes it again at the end, which does nothing.
      await site.close();
    }
    expect(site.unservedRequests).toEqual([]);
    expect(unhandledRejections).toEqual([]);
  });

const find = (
  site: FakeSite,
  urls: string[],
  overrides: Partial<StreamSearch> = {},
) =>
  new StreamFinder(site.context, {
    eventName: "Albany - Syracuse",
    minimumQuality: 720,
    referer: REFERER,
    attemptTimeoutMs: GENEROUS_LIMIT_MS,
    ...overrides,
  }).find(urls);

/** The outcome of a search that the test does not await right away. */
const settle = (search: Promise<FoundVideo>) =>
  search.then(
    (found) => found,
    (error: unknown) => error,
  );

const heightOf = (found: FoundVideo) =>
  found.video.evaluate((video: HTMLVideoElement) => video.videoHeight);

const openTabs = (site: FakeSite): Page[] => site.context.pages();

concurrentTest("finds the video in the page of the link", async (site) => {
  site.serve(LINK_A, videoPage({ height: 720 }));

  const found = await find(site, [LINK_A]);

  expect(found.page.url()).toBe(LINK_A);
  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  expect(openTabs(site)).toEqual([found.page]);
});

concurrentTest("finds a video that is added to the page late", async (site) => {
  site.serve(LINK_A, lateVideoPage(300));

  const found = await find(site, [LINK_A]);

  expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
});

concurrentTest(
  "finds the video in an iframe of another origin",
  async (site) => {
    site.serve(LINK_A, framePage("http://player.test/embed"));
    site.serve("http://player.test/embed", videoPage());

    const found = await find(site, [LINK_A]);

    expect(await found.video.ownerFrame()).not.toBe(found.page.mainFrame());
    expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  },
);

concurrentTest(
  "finds the video in an iframe that is added late",
  async (site) => {
    site.serve(LINK_A, framePage("http://player.test/embed", 300));
    site.serve("http://player.test/embed", videoPage());

    const found = await find(site, [LINK_A]);

    expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  },
);

concurrentTest(
  "discards a 480p video and moves on to the next link",
  async (site) => {
    site.serve(LINK_A, videoPage({ height: 480 }));
    site.serve(LINK_B, videoPage({ height: 720 }));
    const progress: [number, number][] = [];

    const found = await find(site, [LINK_A, LINK_B], {
      onAttempt: (index, total) => progress.push([index, total]),
    });

    expect(found.page.url()).toBe(LINK_B);
    expect(openTabs(site)).toEqual([found.page]);
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);
  },
);

concurrentTest(
  "accepts a video that reaches 720p after it loaded",
  async (site) => {
    site.serve(LINK_A, videoPage({ height: 480, upgradeTo: 720 }));

    const found = await find(site, [LINK_A]);

    expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  },
);

concurrentTest(
  "sends only the origin of the front page as referer",
  async (site) => {
    const referers: (string | undefined)[] = [];
    site.serveWith(LINK_A, async (route) => {
      referers.push(
        (await route.request().headerValue("referer")) ?? undefined,
      );
      await route.fulfill({ contentType: "text/html", body: videoPage() });
    });

    await find(site, [LINK_A]);

    expect(referers).toEqual([REFERER]);
  },
);

concurrentTest(
  "closes a popup of the site while the attempt is still running",
  async (site) => {
    const gate = "http://stream-a.test/gate";
    const gateHold = site.hold(gate, "");
    site.serve(LINK_A, gatedVideoPage(gate, popupScript(ADS)));
    const created: Page[] = [];
    site.context.on("page", (page) => created.push(page));
    const outcome = settle(
      find(site, [LINK_A], { attemptTimeoutMs: GATED_LIMIT_MS }),
    );

    // The tab and its popup appear; the video cannot win until the gate opens.
    await expect
      .poll(() => created.length, { timeout: REACTS_WITHIN_MS })
      .toBe(2);
    await expect
      .poll(() => openTabs(site).length, { timeout: REACTS_WITHIN_MS })
      .toBe(1);
    gateHold.release();

    const found = (await outcome) as FoundVideo;
    expect(found.page.url()).toBe(LINK_A);
    expect(openTabs(site)).toEqual([found.page]);
  },
);

concurrentTest(
  "closes a slow popup that answers between two attempts",
  async (site) => {
    const slowAd = "http://ads.test/slow";
    const slowAdHold = site.hold(slowAd, "<p>ad</p>");
    const gate = "http://stream-b.test/gate";
    const gateHold = site.hold(gate, "");
    const secondAttempt = Promise.withResolvers<void>();
    const created: Page[] = [];
    site.context.on("page", (page) => created.push(page));
    site.serve(LINK_A, videoPage({ height: 480, script: popupScript(slowAd) }));
    site.serve(LINK_B, gatedVideoPage(gate));
    const outcome = settle(
      find(site, [LINK_A, LINK_B], {
        attemptTimeoutMs: GATED_LIMIT_MS,
        onAttempt: (index) => {
          if (index !== 2) return;
          slowAdHold.release();
          secondAttempt.resolve();
        },
      }),
    );

    // The site's own tab closes, which moves the search on to link B.
    await site.whenRequested(slowAd);
    await openTabs(site)
      .find((tab) => tab.url() === LINK_A)
      ?.close();
    await secondAttempt.promise;
    // Tabs opened: A, the popup and B.
    await expect
      .poll(() => created.length, { timeout: REACTS_WITHIN_MS })
      .toBe(3);
    await expect
      .poll(() => openTabs(site).length, { timeout: REACTS_WITHIN_MS })
      .toBe(1);
    gateHold.release();

    const found = (await outcome) as FoundVideo;
    expect(found.page.url()).toBe(LINK_B);
    expect(openTabs(site)).toEqual([found.page]);
  },
);

concurrentTest(
  "is not interrupted by an iframe that unmounts",
  async (site) => {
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

    const found = await find(site, [LINK_A]);

    expect(await heightOf(found)).toBeGreaterThanOrEqual(720);
  },
);

concurrentTest(
  "gives up on a link that does not answer and tries the next one",
  async (site) => {
    site.hold(LINK_A, "");
    site.serve(LINK_B, videoPage());

    const found = await find(site, [LINK_A, LINK_B]);

    expect(found.page.url()).toBe(LINK_B);
    expect(openTabs(site)).toEqual([found.page]);
    // Let a late rejection of the abandoned link show up before the checks.
    await new Promise((resolve) => setTimeout(resolve, 200));
  },
);

concurrentTest(
  "reports every link that failed in a StreamNotFoundError",
  async (site) => {
    site.hold(LINK_A, "");
    site.serve(LINK_B, videoPage({ height: 480 }));

    const failure = await settle(
      find(site, [LINK_A, LINK_B], {
        attemptTimeoutMs: SHORT_LIMIT_MS,
      }),
    );

    expect(failure).toBeInstanceOf(StreamNotFoundError);
    const { attempts, eventName, minimumQuality } =
      failure as StreamNotFoundError;
    expect({ eventName, minimumQuality }).toEqual({
      eventName: "Albany - Syracuse",
      minimumQuality: 720,
    });
    expect(attempts.map((attempt) => attempt.url)).toEqual([LINK_A, LINK_B]);
    expect(attempts[0]?.reason).toMatch(/no 720p video within 400 ms/);
    expect(attempts[1]?.reason).toMatch(/no 720p video within 400 ms/);
    expect(openTabs(site)).toEqual([]);
  },
);

/** Waits until the attempt has navigated, so that it only waits for video. */
const loadedTab = async (site: FakeSite, url: string): Promise<Page> => {
  await site.whenRequested(url);
  const tab = openTabs(site)[0]!;
  await expect.poll(() => tab.url(), { timeout: REACTS_WITHIN_MS }).toBe(url);
  await tab.waitForLoadState("domcontentloaded");
  return tab;
};

concurrentTest(
  "fails a link whose tab is closed during the attempt",
  async (site) => {
    site.serve(LINK_A, videoPage({ height: 480 }));
    const outcome = settle(find(site, [LINK_A]));

    await (await loadedTab(site, LINK_A)).close();

    expect(await outcome).toMatchObject({
      attempts: [{ url: LINK_A, reason: "the tab was closed" }],
    });
  },
);

concurrentTest(
  "fails a link whose tab crashes during the attempt",
  async (site) => {
    site.serve(LINK_A, videoPage({ height: 480 }));
    // Linux takes about two seconds to report a crash: the limit must not win.
    const outcome = settle(
      find(site, [LINK_A], { attemptTimeoutMs: GATED_LIMIT_MS }),
    );
    const tab = await loadedTab(site, LINK_A);

    const session = await site.context.newCDPSession(tab);
    await session.send("Page.crash").catch(() => undefined);

    expect(await outcome).toMatchObject({
      attempts: [{ url: LINK_A, reason: "the tab crashed" }],
    });
  },
);

concurrentTest(
  "stops closing new tabs once the search is over",
  async (site) => {
    site.serve(LINK_A, videoPage());

    await find(site, [LINK_A]);
    const later = await site.context.newPage();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(later.isClosed()).toBe(false);
  },
);

concurrentTest(
  "rethrows instead of moving on when the browser is closed",
  async (site) => {
    site.hold(LINK_A, "");
    const outcome = settle(find(site, [LINK_A, LINK_B]));
    await site.whenRequested(LINK_A);

    await site.context.close();

    expect(await outcome).toBeInstanceOf(BrowserClosedError);
  },
);

concurrentTest(
  "opens no link when the user leaves while a popup is still closing",
  async (site) => {
    site.serve(LINK_A, videoPage());
    const userLeft = new AbortController();
    const popup = await site.context.newPage();
    // Emitted before close() resolves, so the attempt has not started yet.
    popup.once("close", () => userLeft.abort());

    const outcome = await settle(
      find(site, [LINK_A], { keepOpen: new Set(), userLeft: userLeft.signal }),
    );

    expect(outcome).toBeInstanceOf(BrowserClosedError);
    expect(site.requestedUrls).toEqual([]);
  },
);
