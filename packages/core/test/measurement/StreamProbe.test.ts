import { expect, onTestFinished, vi } from "vitest";
import { BrowserClosedError } from "../../src/errors.ts";
import {
  StreamProbe,
  type ProbeOptions,
} from "../../src/measurement/StreamProbe.ts";
import { GATED_LIMIT_MS, REACTS_WITHIN_MS } from "../support/limits.ts";
import { openLocalSite, type LocalSite } from "../support/localSite.ts";
import { test } from "../support/localSiteTest.ts";
import { hlsMaster, hlsPlaylist, mpd } from "../support/manifests.ts";
import { framePage, htmlPage } from "../support/pages.ts";
import {
  delayVideo,
  SEGMENT_1080P,
  SEGMENT_720P,
} from "../support/segments.ts";

const EVENT = "http://event.test/";
const PLAYER = "http://player.test/";
const CDN = "http://cdn.test/";
const PLAYLIST = `${CDN}live.m3u8`;
const MASTER = `${CDN}master.m3u8`;
const KB = 1024;
/** No other timer has this duration, so that a test can find it and fire it. */
const FIRED_LIMIT_MS = 20_123;
/** From the last request until the probe has surely read its answer. */
const SETTLE_MS = 2_000;

const USER_AGENT = "Mozilla/5.0 Chrome/1.0";

/** A player in an iframe of another site that asks for the URLs in order. */
const servePlayer = (site: LocalSite, ...urls: string[]) => {
  site.serveHtml(EVENT, framePage(PLAYER));
  site.serveHtml(
    PLAYER,
    htmlPage(
      "",
      `(async () => {
        for (const url of ${JSON.stringify(urls)}) {
          await fetch(url).then((r) => r.text()).catch(() => undefined);
        }
      })();`,
    ),
  );
};

const serveText = (site: LocalSite, url: string, body: string) =>
  site.serve(url, { type: "text/plain", body });

/** Measures the page, and checks that it leaves nothing open behind. */
const probe = async (
  site: LocalSite,
  options: Partial<ProbeOptions> = {},
  stream: Parameters<typeof StreamProbe.open>[1] = {
    url: EVENT,
    type: "iframe",
  },
) => {
  const opened = await StreamProbe.open(site.browser, stream, {
    timeoutMs: GATED_LIMIT_MS,
    userAgent: USER_AGENT,
    ...options,
  });
  try {
    return await opened.measure();
  } finally {
    await opened.close();
    expect(site.browser.contexts()).toHaveLength(0);
  }
};

/** Spies on the limit of the measurement, and ends its time when it is called. */
const controlTime = () => {
  const spy = vi.spyOn(globalThis, "setTimeout");
  onTestFinished(() => spy.mockRestore());
  return () =>
    spy.mock.calls.find(([, delay]) => delay === FIRED_LIMIT_MS)?.[0]();
};

/**
 * Measures the page and ends its time once these requests have arrived, as
 * many times as they are listed. It fails when they never do.
 */
const probeUntil = async (site: LocalSite, ...urls: string[]) => {
  const runOut = controlTime();
  const measuring = probe(site, { timeoutMs: FIRED_LIMIT_MS });
  await vi.waitFor(
    () =>
      urls.forEach((url) =>
        // Chromium repeats a request whose connection was cut, so there may be more.
        expect(requestsOf(site, url).length, url).toBeGreaterThanOrEqual(
          urls.filter((other) => other === url).length,
        ),
      ),
    { timeout: REACTS_WITHIN_MS, interval: 20 },
  );
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  runOut();
  return measuring;
};

const requestsOf = (site: LocalSite, url: string) =>
  site.requestedUrls.filter((requested) => requested === url);

test("measures a live playlist without a master from its segment", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts", "2.ts", "3.ts", "4.ts"]));
  site.serve(`${CDN}2.ts`, { type: "video/mp2t", body: SEGMENT_720P });

  const measurement = await probe(site);

  expect(measurement).toEqual({
    url: EVENT,
    status: "live",
    manifestUrl: PLAYLIST,
    variants: [],
    quality: 720,
    latencyMs: expect.any(Number) as number,
    durationMs: expect.any(Number) as number,
  });
  // Like a player: the third from the end, asked for by the page of the player.
  expect(site.requestedUrls.filter((url) => url.endsWith(".ts"))).toEqual([
    `${CDN}2.ts`,
  ]);
  expect(site.requestOf(`${CDN}2.ts`)?.headers).toMatchObject({
    referer: PLAYER,
    "user-agent": USER_AGENT,
  });
});

test("counts the latency from the navigation to the first bytes, not to the last", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  const firstByteDelayMs = 300;
  const restDelayMs = 1_500;
  site.serveWith(`${CDN}1.ts`, (_request, response) => {
    setTimeout(() => {
      response.writeHead(200, { "access-control-allow-origin": "*" });
      response.write(SEGMENT_720P.subarray(0, 1_000));
      setTimeout(() => response.end(SEGMENT_720P.subarray(1_000)), restDelayMs);
    }, firstByteDelayMs);
  });

  const measurement = await probe(site);

  if (measurement.status !== "live") throw new Error(measurement.reason);
  expect(measurement.latencyMs).toBeGreaterThanOrEqual(firstByteDelayMs - 5);
  // The rest of the segment is in the duration, and not in the latency.
  expect(measurement.durationMs - measurement.latencyMs).toBeGreaterThanOrEqual(
    restDelayMs - 50,
  );
});

test("downloads more of the segment only when its height comes late", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: delayVideo(SEGMENT_1080P, 1_200 * KB) });

  expect(await probe(site)).toMatchObject({ status: "live", quality: 1080 });
  expect(requestsOf(site, `${CDN}1.ts`)).toHaveLength(2);
});

test("is live without a quality when nothing says it", async ({ site }) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: "encrypted" });

  const measurement = await probe(site);

  expect(measurement.status).toBe("live");
  expect(measurement).toHaveProperty("quality", undefined);
});

test("is live when the time runs out while it reads the height", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  const runOut = controlTime();
  let requests = 0;
  site.serveWith(`${CDN}1.ts`, (_request, response) => {
    requests += 1;
    // The second request, for more bytes, never gets an answer.
    if (requests > 1) {
      runOut();
      return;
    }
    response
      .writeHead(200, { "access-control-allow-origin": "*" })
      .end(delayVideo(SEGMENT_720P, 300 * KB));
  });

  const measurement = await probe(site, { timeoutMs: FIRED_LIMIT_MS });

  expect(measurement.status).toBe("live");
  expect(requests).toBe(2);
});

test("takes the quality and the variants from the master, and measures the best one", async ({
  site,
}) => {
  // The player asks for the lowest variant too: it is not another candidate.
  servePlayer(site, MASTER, `${CDN}480.m3u8`);
  serveText(
    site,
    MASTER,
    hlsMaster([
      { uri: "480.m3u8", height: 480, bandwidth: 1_000 },
      { uri: "1080.m3u8", height: 1080, bandwidth: 3_000 },
    ]),
  );
  serveText(site, `${CDN}480.m3u8`, hlsPlaylist(["480.ts"]));
  serveText(site, `${CDN}1080.m3u8`, hlsPlaylist(["1080.ts"]));
  site.serve(`${CDN}480.ts`, { body: SEGMENT_720P });
  // The master wins over the 720 lines of the segment.
  site.serve(`${CDN}1080.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({
    status: "live",
    manifestUrl: MASTER,
    quality: 1080,
    variants: [
      { height: 480, bandwidth: 1_000 },
      { height: 1080, bandwidth: 3_000 },
    ],
  });
});

test("reads the segment when the master does not say the height", async ({
  site,
}) => {
  servePlayer(site, MASTER);
  serveText(
    site,
    MASTER,
    hlsMaster([
      { uri: "low.m3u8", bandwidth: 1_000 },
      { uri: "high.m3u8", bandwidth: 9_000 },
    ]),
  );
  serveText(site, `${CDN}high.m3u8`, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: SEGMENT_1080P });

  expect(await probe(site)).toMatchObject({
    quality: 1080,
    variants: [{ bandwidth: 1_000 }, { bandwidth: 9_000 }],
  });
});

test("goes down to the next variant when the best one is broken", async ({
  site,
}) => {
  servePlayer(site, MASTER);
  serveText(
    site,
    MASTER,
    hlsMaster([
      { uri: "720.m3u8", height: 720 },
      { uri: "1080.m3u8", height: 1080 },
      { uri: "1440.m3u8", height: 1440 },
    ]),
  );
  site.serve(`${CDN}1440.m3u8`, { status: 503 });
  serveText(site, `${CDN}1080.m3u8`, hlsPlaylist(["1080.ts"]));
  site.serve(`${CDN}1080.ts`, { status: 403 });
  serveText(site, `${CDN}720.m3u8`, hlsPlaylist(["720.ts"]));
  site.serve(`${CDN}720.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({ status: "live", quality: 720 });
});

test("does not take an error page with status 200 for a segment", async ({
  site,
}) => {
  servePlayer(site, MASTER);
  serveText(
    site,
    MASTER,
    hlsMaster([
      { uri: "1080.m3u8", height: 1080 },
      { uri: "720.m3u8", height: 720 },
    ]),
  );
  serveText(site, `${CDN}1080.m3u8`, hlsPlaylist(["error.ts"]));
  serveText(site, `${CDN}720.m3u8`, hlsPlaylist(["good.ts"]));
  site.serveHtml(`${CDN}error.ts`, `<!-- v2 -->${htmlPage("not here")}`);
  site.serve(`${CDN}good.ts`, { type: "video/mp2t", body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({ status: "live", quality: 720 });
});

test("never measures a track with only audio", async ({ site }) => {
  servePlayer(site, MASTER, `${CDN}audio.m3u8`);
  serveText(
    site,
    MASTER,
    hlsMaster([{ uri: "audio.m3u8", codecs: "mp4a.40.2" }]),
  );
  serveText(site, `${CDN}audio.m3u8`, hlsPlaylist(["audio.ts"]));

  expect(await probeUntil(site, `${CDN}audio.m3u8`)).toMatchObject({
    status: "unknown",
  });
  expect(requestsOf(site, `${CDN}audio.ts`)).toEqual([]);
});

test("measures a live MPD", async ({ site }) => {
  const url = `${CDN}live.mpd`;
  servePlayer(site, url);
  site.serve(url, { type: "application/dash+xml", body: mpd() });
  site.serve(`${CDN}v1080-9.m4s`, { body: "video" });

  expect(await probe(site)).toMatchObject({
    status: "live",
    manifestUrl: url,
    quality: 1080,
    variants: [
      { height: 720, bandwidth: 720_000 },
      { height: 1080, bandwidth: 1_080_000 },
    ],
  });
});

test("skips a video ad, which ended, and waits for the live stream", async ({
  site,
}) => {
  const ad = `${CDN}ad.m3u8`;
  servePlayer(site, ad, PLAYLIST);
  serveText(site, ad, hlsPlaylist(["ad.ts"], { ended: true }));
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({
    status: "live",
    manifestUrl: PLAYLIST,
  });
  expect(requestsOf(site, `${CDN}ad.ts`)).toEqual([]);
});

test("skips an ad with a master too", async ({ site }) => {
  servePlayer(site, MASTER);
  serveText(site, MASTER, hlsMaster([{ uri: "ad.m3u8", height: 720 }]));
  serveText(site, `${CDN}ad.m3u8`, hlsPlaylist(["ad.ts"], { ended: true }));

  expect(await probeUntil(site, `${CDN}ad.m3u8`)).toMatchObject({
    status: "unknown",
    reason: "the playlist has ended",
  });
});

test("reads the playlist again when its segment has expired", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  let reads = 0;
  site.serveWith(PLAYLIST, (_request, response) => {
    reads += 1;
    response
      .writeHead(200, { "access-control-allow-origin": "*" })
      .end(hlsPlaylist(reads === 1 ? ["1.ts"] : ["2.ts", "3.ts"]));
  });
  site.serve(`${CDN}1.ts`, { status: 404 });
  site.serve(`${CDN}3.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({ status: "live", quality: 720 });
});

test("does not know when the new segment is missing as well", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { status: 404 });

  expect(await probeUntil(site, `${CDN}1.ts`, `${CDN}1.ts`)).toMatchObject({
    status: "unknown",
    reason: "a segment answered 404",
  });
});

test.for([404, 410])(
  "is gone at once when the page answers %i",
  async (status, { site }) => {
    site.serve(EVENT, { status, type: "text/html", body: htmlPage() });

    expect(await probe(site)).toMatchObject({
      status: "gone",
      reason: `the page answered ${status}`,
    });
  },
);

test("is gone when every playlist is missing, also when asked for again", async ({
  site,
}) => {
  const other = `${CDN}other.m3u8`;
  servePlayer(site, PLAYLIST, other);
  site.serve(PLAYLIST, { status: 404 });
  site.serve(other, { status: 410 });

  expect(
    await probeUntil(site, PLAYLIST, PLAYLIST, other, other),
  ).toMatchObject({
    status: "gone",
  });
});

test("is live when a missing playlist works the second time", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  let reads = 0;
  site.serveWith(PLAYLIST, (_request, response) => {
    reads += 1;
    response
      .writeHead(reads === 1 ? 404 : 200, {
        "access-control-allow-origin": "*",
      })
      .end(hlsPlaylist(["1.ts"]));
  });
  site.serve(`${CDN}1.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({ status: "live" });
});

test.for([
  ["another one is forbidden", { status: 403 }],
  ["another one is not a playlist", { type: "text/html", body: "sorry" }],
] as const)(
  "does not know when a playlist is missing but %s",
  async ([, answer], { site }) => {
    const other = `${CDN}other.m3u8`;
    servePlayer(site, PLAYLIST, other);
    site.serve(PLAYLIST, { status: 404 });
    site.serve(other, answer);

    expect(await probeUntil(site, PLAYLIST, PLAYLIST, other)).toMatchObject({
      status: "unknown",
    });
  },
);

test("does not know when a playlist is missing but another one never answers", async ({
  site,
}) => {
  const other = `${CDN}other.m3u8`;
  servePlayer(site, PLAYLIST, other);
  site.serve(PLAYLIST, { status: 404 });
  site.serveWith(other, () => undefined);

  expect(await probeUntil(site, PLAYLIST, PLAYLIST, other)).toMatchObject({
    status: "unknown",
  });
});

test("does not know when the missing playlist cannot be asked for again", async ({
  site,
}) => {
  servePlayer(site, PLAYLIST);
  let reads = 0;
  site.serveWith(PLAYLIST, (_request, response) => {
    reads += 1;
    if (reads > 1) response.destroy();
    else {
      response.writeHead(404, { "access-control-allow-origin": "*" }).end();
    }
  });

  expect(await probeUntil(site, PLAYLIST, PLAYLIST)).toMatchObject({
    status: "unknown",
  });
});

/** A page with a player whose only playlist is missing, and another iframe. */
const serveWithAd = (site: LocalSite, adScript: string) => {
  const ad = "http://ads.test/";
  servePlayer(site, PLAYLIST);
  site.serve(PLAYLIST, { status: 404 });
  site.serveHtml(ad, htmlPage("", adScript));
  site.serveHtml(
    EVENT,
    htmlPage(`<iframe src="${ad}"></iframe><iframe src="${PLAYER}"></iframe>`),
  );
};

test.for([
  ["is forbidden", { status: 403 }],
  ["is broken", { status: 503, type: "text/html" }],
  ["never answers", undefined],
  ["fails", "cut"],
] as const)(
  "does not know when a playlist is missing but another request of the player %s",
  async ([, answer], { site }) => {
    const other = `${CDN}play?id=7`;
    servePlayer(site, PLAYLIST, other);
    site.serve(PLAYLIST, { status: 404 });
    if (typeof answer === "object") site.serve(other, answer);
    else {
      site.serveWith(other, (_request, response) => {
        if (answer === "cut") response.destroy();
      });
    }

    expect(await probeUntil(site, PLAYLIST, PLAYLIST, other)).toMatchObject({
      status: "unknown",
    });
  },
);

test("is gone when the other requests of the player are of something else", async ({
  site,
}) => {
  const texts = `${CDN}texts`;
  const counter = `${CDN}counter`;
  const config = `${CDN}config`;
  servePlayer(site, PLAYLIST, texts, counter, config);
  site.serve(PLAYLIST, { status: 404 });
  site.serve(texts, { type: "text/plain", body: "hello" });
  site.serve(counter, { status: 503, type: "application/json", body: "{}" });
  site.serve(config, { status: 404 });

  expect(
    await probeUntil(site, PLAYLIST, PLAYLIST, texts, counter, config),
  ).toMatchObject({ status: "gone" });
});

test("is gone when only the requests of an ad fail", async ({ site }) => {
  const broken = "http://ads.test/broken";
  const silent = "http://ads.test/silent";
  serveWithAd(site, `fetch("${broken}"); fetch("${silent}");`);
  site.serve(broken, { status: 503 });
  site.serveWith(silent, () => undefined);

  expect(
    await probeUntil(site, PLAYLIST, PLAYLIST, broken, silent),
  ).toMatchObject({ status: "gone" });
});

test("does not know when a playlist is missing but a video arrives, in any frame", async ({
  site,
}) => {
  const video = "http://ads.test/video";
  serveWithAd(
    site,
    `const video = document.createElement("video");
    video.src = "${video}";
    video.load();`,
  );
  site.serve(video, { type: "video/mp4", body: "video" });

  expect(await probeUntil(site, PLAYLIST, PLAYLIST, video)).toMatchObject({
    status: "unknown",
  });
});

/** A player that asks for its playlist again and again. */
const serveRefreshingPlayer = (site: LocalSite) => {
  site.serveHtml(
    EVENT,
    htmlPage("", `setInterval(() => fetch("${PLAYLIST}"), 100);`),
  );
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
};

test("tries a playlist again when its segment fails once", async ({ site }) => {
  serveRefreshingPlayer(site);
  let requests = 0;
  site.serveWith(`${CDN}1.ts`, (_request, response) => {
    requests += 1;
    response
      .writeHead(requests === 1 ? 503 : 200, {
        "access-control-allow-origin": "*",
      })
      .end(SEGMENT_720P);
  });

  expect(await probe(site)).toMatchObject({ status: "live", quality: 720 });
  expect(requests).toBe(2);
});

test("tries a playlist three times at most", async ({ site }) => {
  serveRefreshingPlayer(site);
  site.serve(`${CDN}1.ts`, { status: 503 });

  expect(
    await probeUntil(
      site,
      ...Array<string>(10).fill(PLAYLIST),
      ...Array<string>(3).fill(`${CDN}1.ts`),
    ),
  ).toMatchObject({ status: "unknown", reason: "a segment answered 503" });
  expect(requestsOf(site, `${CDN}1.ts`)).toHaveLength(3);
});

test.for([403, 503])(
  "does not know when the page answers %i, and ends at once",
  async (status, { site }) => {
    site.serve(EVENT, { status, type: "text/html", body: htmlPage() });

    expect(await probe(site)).toMatchObject({
      status: "unknown",
      reason: `the page answered ${status}`,
    });
  },
);

test("does not know when the navigation fails, and ends at once", async ({
  site,
}) => {
  site.serveWith(EVENT, (_request, response) => response.destroy());

  const measurement = await probe(site);

  expect(measurement).toMatchObject({
    status: "unknown",
    reason: expect.stringContaining("net::ERR_EMPTY_RESPONSE") as string,
  });
});

test("does not know when the page asks for no playlist", async ({ site }) => {
  site.serveHtml(EVENT, htmlPage());

  expect(await probe(site, { timeoutMs: 1_000 })).toMatchObject({
    status: "unknown",
    reason: "no playlist within 1000 ms",
  });
});

test("does not know when the tab closes", async ({ site }) => {
  site.serveWith(EVENT, () => undefined);
  const measuring = probe(site);
  await site.whenRequested(EVENT);
  await site.browser.contexts()[0]?.pages()[0]?.close();

  expect(await measuring).toMatchObject({
    status: "unknown",
    reason: "the tab was closed",
  });
});

test("closes the popups of the page, and goes on", async ({ site }) => {
  const popup = "http://ads.test/";
  site.serveHtml(popup, htmlPage("ad"));
  site.serveHtml(
    EVENT,
    htmlPage(
      "",
      `const popup = window.open("${popup}");
      // The player only starts when the popup is gone.
      const timer = setInterval(() => {
        if (!popup?.closed) return;
        clearInterval(timer);
        fetch("${PLAYLIST}");
      }, 50);`,
    ),
  );
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: SEGMENT_720P });

  expect(await probe(site)).toMatchObject({ status: "live" });
});

test("measures a stream that is a playlist itself", async ({ site }) => {
  serveText(site, PLAYLIST, hlsPlaylist(["1.ts"]));
  site.serve(`${CDN}1.ts`, { body: SEGMENT_720P });

  expect(await probe(site, {}, { url: PLAYLIST, type: "m3u8" })).toMatchObject({
    status: "live",
    manifestUrl: PLAYLIST,
    quality: 720,
  });
});

test.for([
  [{ status: 404 }, "gone", "the playlist answered 404"],
  [{ status: 403 }, "unknown", "a playlist answered 403"],
  [{ body: "sorry" }, "unknown", "a playlist could not be read"],
  [
    { body: hlsPlaylist(["1.ts"], { ended: true }) },
    "unknown",
    "the playlist has ended",
  ],
  [{ headers: {}, status: 404 }, "unknown", "Failed to fetch"], // no CORS
] as const)(
  "a playlist by itself that answers %o is %s",
  async ([answer, status, reason], { site }) => {
    site.serve(PLAYLIST, answer);

    expect(
      await probe(site, {}, { url: PLAYLIST, type: "m3u8" }),
    ).toMatchObject({
      status,
      reason: expect.stringContaining(reason) as string,
    });
  },
);

test("measures a playlist by itself that is only missing the first time", async ({
  site,
}) => {
  let reads = 0;
  site.serveWith(PLAYLIST, (_request, response) => {
    reads += 1;
    response
      .writeHead(reads === 1 ? 404 : 200, {
        "access-control-allow-origin": "*",
      })
      .end(hlsPlaylist(["1.ts"]));
  });
  site.serve(`${CDN}1.ts`, { body: SEGMENT_720P });

  expect(await probe(site, {}, { url: PLAYLIST, type: "m3u8" })).toMatchObject({
    status: "live",
  });
});

test("ends with the reason of its signal", async ({ site }) => {
  site.serveWith(EVENT, () => undefined);
  const controller = new AbortController();
  const reason = new Error("shutdown");

  const rejection = expect(
    probe(site, { signal: controller.signal }),
  ).rejects.toBe(reason);
  await site.whenRequested(EVENT);
  controller.abort(reason);

  await rejection;
});

test.for(["iframe", "m3u8"] as const)(
  "rejects when the browser closes while it measures an %s",
  async (type) => {
    const site = await openLocalSite();
    onTestFinished(() => site.close());
    site.serveWith(EVENT, () => undefined);

    const rejection = expect(
      probe(site, {}, { url: EVENT, type }),
    ).rejects.toBeInstanceOf(BrowserClosedError);
    await site.whenRequested(EVENT);
    await site.browser.close();

    await rejection;
  },
);

test("closes its context when the tab does not open", async ({ site }) => {
  const newContext = site.browser.newContext.bind(site.browser);
  const spy = vi
    .spyOn(site.browser, "newContext")
    .mockImplementationOnce(async (options) => {
      const context = await newContext(options);
      vi.spyOn(context, "newPage").mockRejectedValueOnce(new Error("closing"));
      return context;
    });
  onTestFinished(() => spy.mockRestore());

  await expect(probe(site)).rejects.toBeInstanceOf(BrowserClosedError);
  expect(site.browser.contexts()).toHaveLength(0);
});
