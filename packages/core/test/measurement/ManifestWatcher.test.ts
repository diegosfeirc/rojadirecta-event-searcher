import type { Page } from "playwright";
import { expect } from "vitest";
import {
  ManifestWatcher,
  type FoundManifest,
} from "../../src/measurement/ManifestWatcher.ts";
import { test } from "../support/localSiteTest.ts";
import { hlsPlaylist } from "../support/manifests.ts";
import { framePage, htmlPage } from "../support/pages.ts";

const EVENT = "http://event.test/";
const MIDDLE = "http://middle.test/";
const PLAYER = "http://player.test/";
const PLAYLIST = "http://cdn.test/live.m3u8";
const LIVE = hlsPlaylist(["1.ts"]);
const HLS_TYPE = "application/vnd.apple.mpegurl";

/** Asks for the URLs one after the other, whatever each one answers. */
const fetchAll = (...urls: string[]) =>
  htmlPage(
    "",
    `(async () => {
      for (const url of ${JSON.stringify(urls)}) {
        await fetch(url).then((r) => r.arrayBuffer()).catch(() => undefined);
      }
    })();`,
  );

/** Watches the page, and lets the test wait until something is found. */
const watch = (page: Page) => {
  const found: FoundManifest[] = [];
  const missing: { url: string; frameUrl: string }[] = [];
  const first = Promise.withResolvers<FoundManifest>();
  const firstMissing = Promise.withResolvers<void>();
  const watcher = new ManifestWatcher(page, {
    onFound: (manifest) => {
      found.push(manifest);
      first.resolve(manifest);
    },
    onMissing: (url, frame) => {
      missing.push({ url, frameUrl: frame.url() });
      firstMissing.resolve();
    },
  });
  watcher.start();
  return {
    watcher,
    found,
    missing,
    whenFound: first.promise,
    whenMissing: firstMissing.promise,
  };
};

test("finds the playlist of a player two iframes deep in other sites", async ({
  site,
  page,
}) => {
  site.serveHtml(EVENT, framePage(MIDDLE));
  site.serveHtml(MIDDLE, framePage(PLAYER));
  site.serveHtml(PLAYER, fetchAll(PLAYLIST));
  site.serve(PLAYLIST, { type: HLS_TYPE, body: LIVE });
  const { watcher, whenFound } = watch(page);

  await page.goto(EVENT);
  const { url, manifest, frame } = await whenFound;

  expect(url).toBe(PLAYLIST);
  expect(manifest.kind).toBe("media");
  expect(frame.url()).toBe(PLAYER);
  expect([...watcher.requestedUrls]).toEqual([PLAYLIST]);
});

test.for([
  ["as plain text", "text/plain; charset=utf-8"],
  ["without a type", undefined],
] as const)(
  "finds a playlist without an extension, served %s",
  async ([, type], { site, page }) => {
    const url = "http://cdn.test/play?id=7";
    site.serveHtml(EVENT, fetchAll(url));
    site.serve(url, { type, body: LIVE });
    const { whenFound } = watch(page);

    await page.goto(EVENT);

    expect((await whenFound).url).toBe(url);
  },
);

test("reads neither JSON, images, segments nor big files, even if they look like a playlist", async ({
  site,
  page,
}) => {
  const others = {
    "http://cdn.test/config": "application/json",
    "http://cdn.test/logo": "image/png",
    "http://cdn.test/segment": "video/mp2t",
    "http://cdn.test/1.ts": "text/plain",
  };
  for (const [url, type] of Object.entries(others)) {
    site.serve(url, { type, body: LIVE });
  }
  const big = "http://cdn.test/big";
  site.serve(big, {
    type: "text/plain",
    body: LIVE + "\n".repeat(2 * 1024 * 1024),
  });
  site.serveHtml(EVENT, fetchAll(...Object.keys(others), big, PLAYLIST));
  site.serve(PLAYLIST, { type: HLS_TYPE, body: LIVE });
  const { found, whenFound } = watch(page);

  await page.goto(EVENT);
  await whenFound;

  expect(found.map(({ url }) => url)).toEqual([PLAYLIST]);
});

test.for(["says its size", "does not say its size"])(
  "does not read a playlist that is too big and %s",
  async (size, { site, page }) => {
    const big = "http://cdn.test/big.m3u8";
    const body = LIVE + "\n".repeat(5 * 1024 * 1024);
    site.serveHtml(EVENT, fetchAll(big, PLAYLIST));
    if (size === "says its size") site.serve(big, { type: HLS_TYPE, body });
    else {
      site.serveWith(big, (_request, response) => {
        response.writeHead(200, { "access-control-allow-origin": "*" });
        response.write(body, () => response.end());
      });
    }
    site.serve(PLAYLIST, { type: HLS_TYPE, body: LIVE });
    const { found, whenFound } = watch(page);

    await page.goto(EVENT);
    await whenFound;

    expect(found.map(({ url }) => url)).toEqual([PLAYLIST]);
  },
);

test("does not say that only missing ones answered when it could not read a big one", async ({
  site,
  page,
}) => {
  const missing = "http://cdn.test/missing.m3u8";
  const big = "http://cdn.test/play?id=7";
  site.serveHtml(EVENT, fetchAll(missing, big));
  site.serve(missing, { status: 404 });
  site.serveWith(big, (_request, response) => {
    response.writeHead(200, {
      "access-control-allow-origin": "*",
      "content-type": "text/plain",
    });
    response.write(LIVE + "\n".repeat(5 * 1024 * 1024), () => response.end());
  });
  const { watcher, missing: reported } = watch(page);
  const bigResponse = page.waitForResponse(big);

  await page.goto(EVENT);
  // The watcher asked for the same body before, so it already has it.
  await (await bigResponse).body();

  expect(reported.map(({ url }) => url)).toEqual([missing]);
  expect(watcher.sawOnlyMissing).toBe(false);
});

test("is not blocked by a response that never ends", async ({ site, page }) => {
  const endless = "http://cdn.test/endless.m3u8";
  site.serveHtml(
    EVENT,
    htmlPage("", `fetch("${endless}").then(() => fetch("${PLAYLIST}"));`),
  );
  site.serveWith(endless, (_request, response) => {
    response
      .writeHead(200, { "access-control-allow-origin": "*" })
      .write("#EXTM3U\n");
  });
  site.serve(PLAYLIST, { type: HLS_TYPE, body: LIVE });
  const { watcher, whenFound } = watch(page);

  await page.goto(EVENT);

  expect((await whenFound).url).toBe(PLAYLIST);
  expect([...watcher.requestedUrls]).toEqual([endless, PLAYLIST]);
});

test("names a redirected playlist as the player did, and resolves it where it ended", async ({
  site,
  page,
}) => {
  site.serveHtml(EVENT, fetchAll(PLAYLIST));
  site.serveWith(PLAYLIST, (_request, response) => {
    response
      .writeHead(302, {
        "access-control-allow-origin": "*",
        location: "http://edge.test/a/live.m3u8",
      })
      .end();
  });
  site.serve("http://edge.test/a/live.m3u8", { type: HLS_TYPE, body: LIVE });
  const { watcher, whenFound } = watch(page);

  await page.goto(EVENT);
  const { url, manifest } = await whenFound;

  expect(url).toBe(PLAYLIST);
  expect(manifest.variants[0]?.playlist?.segments).toEqual([
    { url: "http://edge.test/a/1.ts" },
  ]);
  expect([...watcher.requestedUrls]).toEqual([PLAYLIST]);
});

test("reports a manifest that does not exist, but not one that is forbidden", async ({
  site,
  page,
}) => {
  const forbidden = "http://cdn.test/forbidden.m3u8";
  site.serveHtml(EVENT, fetchAll(forbidden, PLAYLIST));
  site.serve(forbidden, { status: 403 });
  site.serve(PLAYLIST, { status: 404 });
  const { watcher, missing, whenMissing } = watch(page);

  await page.goto(EVENT);
  await whenMissing;

  expect(missing).toEqual([{ url: PLAYLIST, frameUrl: EVENT }]);
  expect([...watcher.requestedUrls]).toEqual([forbidden, PLAYLIST]);
  expect(watcher.sawOnlyMissing).toBe(false);
});

test("finds nothing more once it stops", async ({ site, page }) => {
  site.serveHtml(EVENT, fetchAll(PLAYLIST));
  site.serve(PLAYLIST, { type: HLS_TYPE, body: LIVE });
  const { watcher, found } = watch(page);
  watcher.stop();
  const answered = page.waitForEvent("requestfinished", {
    predicate: (request) => request.url() === PLAYLIST,
  });

  await page.goto(EVENT);
  await answered;

  expect(found).toEqual([]);
});
