import type { Browser } from "playwright";
import { expect, onTestFinished, vi } from "vitest";
import { BrowserClosedError } from "../../src/errors.ts";
import { StreamMeter } from "../../src/measurement/StreamMeter.ts";
import { rankStreams } from "../../src/ranking/rankStreams.ts";
import { buildStream } from "../support/domainFixtures.ts";
import { GATED_LIMIT_MS } from "../support/limits.ts";
import { openLocalSite, type LocalSite } from "../support/localSite.ts";
import { test } from "../support/localSiteTest.ts";
import { hlsMaster, hlsPlaylist } from "../support/manifests.ts";
import { htmlPage } from "../support/pages.ts";

const pageOf = (name: string) => `http://${name}.test/`;
const streamOf = (name: string, overrides = {}) =>
  buildStream({ url: pageOf(name), type: "iframe", ...overrides });

/** A page whose player has one live variant of this height. */
const serveLive = (site: LocalSite, name: string, height: number) => {
  const cdn = `http://cdn-${name}.test/`;
  site.serveHtml(pageOf(name), htmlPage("", `fetch("${cdn}master.m3u8");`));
  site.serve(`${cdn}master.m3u8`, {
    body: hlsMaster([{ uri: "live.m3u8", height }]),
  });
  site.serve(`${cdn}live.m3u8`, { body: hlsPlaylist(["1.ts"]) });
  site.serve(`${cdn}1.ts`, { body: "video" });
};

/** A page that answers 503, which is `unknown`, once the test lets it. */
const holdUnknown = (site: LocalSite, name: string) => {
  const released = Promise.withResolvers<void>();
  site.serveWith(pageOf(name), (_request, response) => {
    void released.promise.then(() => response.writeHead(503).end());
  });
  return released.resolve;
};

/** How many contexts were open at once, at most. */
const trackContexts = (browser: Browser) => {
  const newContext = browser.newContext.bind(browser);
  let peak = 0;
  const spy = vi
    .spyOn(browser, "newContext")
    .mockImplementation(async (options) => {
      const context = await newContext(options);
      peak = Math.max(peak, browser.contexts().length);
      return context;
    });
  onTestFinished(() => spy.mockRestore());
  return { spy, peak: () => peak };
};

test("gives measured copies in the same order, without the ones that are gone", async ({
  site,
}) => {
  serveLive(site, "good", 1080);
  site.serve(pageOf("dead"), { status: 404 });
  site.serve(pageOf("blocked"), { status: 403 });
  // Measurements of another day.
  const old = { quality: 480, latencyMs: 9_999, language: "es" };
  const streams = [
    streamOf("blocked", old),
    streamOf("dead", old),
    streamOf("good", old),
  ];
  const before = structuredClone(streams);
  const meter = new StreamMeter(site.browser, { timeoutMs: GATED_LIMIT_MS });

  const result = await meter.measure(streams);

  expect(result.measurements.map(({ url, status }) => [url, status])).toEqual([
    [pageOf("blocked"), "unknown"],
    [pageOf("dead"), "gone"],
    [pageOf("good"), "live"],
  ]);
  const live = result.measurements[2];
  expect(result.streams).toStrictEqual([
    streamOf("blocked", { language: "es" }),
    streamOf("good", {
      language: "es",
      quality: 1080,
      latencyMs: live?.status === "live" ? live.latencyMs : undefined,
    }),
  ]);
  expect(streams).toEqual(before);
  expect(site.browser.contexts()).toHaveLength(0);
});

test("lets the ranking put the best stream first", async ({ site }) => {
  serveLive(site, "low", 360);
  serveLive(site, "high", 1080);
  const streams = [streamOf("low"), streamOf("high")];
  const urls = (ranked: { url: string }[]) => ranked.map(({ url }) => url);
  expect(urls(rankStreams(streams))).toEqual([pageOf("low"), pageOf("high")]);

  const measured = await new StreamMeter(site.browser, {
    timeoutMs: GATED_LIMIT_MS,
  }).measure(streams);

  expect(urls(rankStreams(measured.streams))).toEqual([
    pageOf("high"),
    pageOf("low"),
  ]);
});

test("measures a repeated URL once", async ({ site }) => {
  serveLive(site, "good", 720);
  const meter = new StreamMeter(site.browser, { timeoutMs: GATED_LIMIT_MS });

  const { streams, measurements } = await meter.measure([
    streamOf("good"),
    streamOf("good", { sourceId: "site-b" }),
  ]);

  expect(streams.map(({ sourceId, quality }) => [sourceId, quality])).toEqual([
    ["site-a", 720],
    ["site-b", 720],
  ]);
  expect(measurements).toHaveLength(2);
  expect(
    site.requestedUrls.filter((url) => url === pageOf("good")),
  ).toHaveLength(1);
});

test("gives nothing for nothing", async ({ site }) => {
  await expect(new StreamMeter(site.browser).measure([])).resolves.toEqual({
    streams: [],
    measurements: [],
  });
});

test("shares its turns between calls", async ({ site }) => {
  const names = ["a", "b", "c", "d"];
  const releases = names.map((name) => holdUnknown(site, name));
  const { spy, peak } = trackContexts(site.browser);
  const meter = new StreamMeter(site.browser, {
    concurrency: 2,
    timeoutMs: GATED_LIMIT_MS,
  });

  const first = meter.measure([streamOf("a"), streamOf("b")]);
  const second = meter.measure([streamOf("c"), streamOf("d")]);
  await Promise.all([
    site.whenRequested(pageOf("a")),
    site.whenRequested(pageOf("b")),
  ]);
  expect(spy).toHaveBeenCalledTimes(2);
  releases.forEach((release) => release());
  await Promise.all([first, second]);

  expect(spy).toHaveBeenCalledTimes(4);
  expect(peak()).toBe(2);
});

test("opens nothing more when it is aborted, and closes what it had open", async ({
  site,
}) => {
  holdUnknown(site, "a");
  holdUnknown(site, "b");
  const { spy } = trackContexts(site.browser);
  const meter = new StreamMeter(site.browser, {
    concurrency: 1,
    timeoutMs: GATED_LIMIT_MS,
  });
  const controller = new AbortController();
  const reason = new Error("shutdown");
  const contextsAtTheEnd = meter
    .measure([streamOf("a"), streamOf("b")], { signal: controller.signal })
    .then(
      () => undefined,
      (error: unknown) => ({ error, open: site.browser.contexts().length }),
    );
  await site.whenRequested(pageOf("a"));

  controller.abort(reason);

  expect(await contextsAtTheEnd).toEqual({ error: reason, open: 0 });
  // A later call gets the turn, so the queue of the aborted one is over.
  serveLive(site, "c", 720);
  await meter.measure([streamOf("c")]);
  expect(spy).toHaveBeenCalledTimes(2);
  expect(site.requestedUrls).not.toContain(pageOf("b"));
});

test("an aborted call does not wait for the turns of another", async ({
  site,
}) => {
  const release = holdUnknown(site, "a");
  const meter = new StreamMeter(site.browser, {
    concurrency: 1,
    timeoutMs: GATED_LIMIT_MS,
  });
  const other = meter.measure([streamOf("a")]);
  const controller = new AbortController();
  const queued = meter.measure([streamOf("b")], { signal: controller.signal });
  await site.whenRequested(pageOf("a"));

  controller.abort("shutdown");

  await expect(queued).rejects.toBe("shutdown");
  expect(site.browser.contexts()).toHaveLength(1); // the one of the other call
  release();
  await expect(other).resolves.toMatchObject({
    measurements: [{ status: "unknown" }],
  });
});

test("opens nothing when its signal was already aborted", async ({ site }) => {
  const { spy } = trackContexts(site.browser);

  await expect(
    new StreamMeter(site.browser).measure([streamOf("a")], {
      signal: AbortSignal.abort("shutdown"),
    }),
  ).rejects.toBe("shutdown");
  expect(spy).not.toHaveBeenCalled();
});

test("has the name of a normal Chrome, with its real version", async ({
  site,
}) => {
  site.serve(pageOf("a"), { status: 503 });
  await new StreamMeter(site.browser).measure([streamOf("a")]);

  const userAgent = site.requestOf(pageOf("a"))?.headers["user-agent"];
  const [major] = site.browser.version().split(".");
  expect(userAgent).toContain(` Chrome/${major}.`);
  expect(userAgent).not.toContain("Headless");
});

test("rejects when the browser closes, also if it already was", async () => {
  const site = await openLocalSite();
  onTestFinished(() => site.close());
  holdUnknown(site, "a");
  const meter = new StreamMeter(site.browser, {
    concurrency: 1,
    timeoutMs: GATED_LIMIT_MS,
  });
  const rejection = expect(
    meter.measure([streamOf("a"), streamOf("b")]),
  ).rejects.toBeInstanceOf(BrowserClosedError);
  await site.whenRequested(pageOf("a"));

  await site.browser.close();

  await rejection;
  await expect(
    new StreamMeter(site.browser).measure([streamOf("a")]),
  ).rejects.toBeInstanceOf(BrowserClosedError);
});
