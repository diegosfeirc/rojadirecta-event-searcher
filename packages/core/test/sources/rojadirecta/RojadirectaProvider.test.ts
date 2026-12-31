import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { normalizeLeague } from "../../../src/names/normalizeLeague.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { RojadirectaProvider } from "../../../src/sources/rojadirecta/RojadirectaProvider.ts";
import { buildEvent } from "../../support/domainFixtures.ts";

const readFixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

const SHELL_URL = "https://lrojadirecta.com/";
const APP_JS_URL = "https://lrojadirecta.com/js/app.js";
const API_URL = "https://flyembed-panel.pages.dev/flyembed/matches";

const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("parses lrojadirecta shell -> app.js -> flyembed JSON fixture", async () => {
  const fetcher = vi.fn<PageFetcher>((url) => {
    if (url === SHELL_URL) {
      return Promise.resolve({
        url,
        body: readFixture("lrojadirecta-shell.html"),
        contentType: "text/html",
      });
    }
    if (url === APP_JS_URL) {
      return Promise.resolve({
        url,
        body: new TextEncoder().encode(`const PRIMARY_API_URL = '${API_URL}';`),
        contentType: "application/javascript",
      });
    }
    if (url === API_URL) {
      return Promise.resolve({
        url,
        body: readFixture("flyembed-matches.json"),
        contentType: "application/json",
      });
    }
    return Promise.reject(new Error(`Unexpected URL ${url}`));
  });

  const provider = new RojadirectaProvider({ urls: [SHELL_URL], fetcher });
  const events = await provider.listEvents(WIDE_RANGE);

  expect(events).toHaveLength(4);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("rojadirecta");
  }
  const cavs = events.find((e) => e.title.includes("Cleveland Cavaliers"));
  expect(cavs).toBeDefined();
  expect(cavs?.sport).toBe("basketball");
  expect(cavs?.league).toBe("NBA");

  const streams = await provider.getStreams(cavs!);
  expect(streams).toHaveLength(1);
  expect(streamSchema.safeParse(streams[0]).success).toBe(true);
  expect(streams[0]?.url).toBe("https://flyembed.sbs/embed/20.php");
  expect(streams[0]?.quality).toBeUndefined();
});

test("parses schema.org SportsEvent HTML with mixed encoding, dedupe, Madrid time and languages", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({
      url,
      body: readFixture("schema-sports-event-mixed.html"),
      contentType: "text/html; charset=iso-8859-1",
    }),
  );

  const provider = new RojadirectaProvider({
    urls: ["https://mirror.example/"],
    fetcher,
  });
  const events = await provider.listEvents(WIDE_RANGE);

  // Zurich - Grasshopper & Zurich - Grasshoppers collapse into one event.
  expect(events).toHaveLength(3);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
  }

  const getafe = events.find((e) => e.title === "Getafe - Atl. Madrid");
  expect(getafe).toBeDefined();
  expect(getafe?.sport).toBe("football");
  // 2026-12-12T15:00 in Europe/Madrid (CET = UTC+1) -> 14:00Z
  expect(getafe?.startsAt.toISOString()).toBe("2026-12-12T14:00:00.000Z");
  expect(getafe?.league).toBe("Spain Primera Division");
  expect(getafe?.leagueCountry).toBeUndefined();
  expect(normalizeLeague({ league: getafe!.league! }, getafe!.sport)).toEqual({
    league: "LaLiga",
    leagueCountry: "ES",
  });

  // Raw Latin-1 byte 0xf1 decoded properly as "ñ".
  const tennis = events.find((e) => e.sport === "tennis");
  expect(tennis?.title).toBe("España - Chequia");

  // Streams map cz/du/cr to ISO 639-1, drop invalid "xx1", and leave quality empty.
  const streams = await provider.getStreams(getafe!);
  expect(streams).toHaveLength(5);
  for (const stream of streams) {
    expect(streamSchema.safeParse(stream).success).toBe(true);
    expect(stream.quality).toBeUndefined();
  }
  expect(streams.map((s) => s.language)).toEqual([
    "es",
    "cs",
    "nl",
    "hr",
    undefined,
  ]);

  // Merging Zurich - Grasshopper / Grasshoppers preserves streams from both rows.
  const zurich = events.find((e) => e.title === "Zurich - Grasshopper");
  expect(zurich).toBeDefined();
  const zurichStreams = await provider.getStreams(zurich!);
  expect(zurichStreams.map((s) => s.url)).toEqual([
    "https://stream.example/zurich-1",
    "https://stream.example/zurich-2",
  ]);
});

test("falls back to the next configured URL when the first one fails", async () => {
  const fetcher: PageFetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("HTTP 502"))
    .mockResolvedValueOnce({
      url: "https://backup.example/",
      body: readFixture("schema-sports-event-mixed.html"),
    });

  const provider = new RojadirectaProvider({
    urls: ["https://broken.example/", "https://backup.example/"],
    fetcher,
  });
  const events = await provider.listEvents(WIDE_RANGE);

  expect(events).toHaveLength(3);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("getStreams ignores references from other sources", async () => {
  const fetcher = vi.fn();
  const provider = new RojadirectaProvider({ urls: [SHELL_URL], fetcher });

  const streams = await provider.getStreams(
    buildEvent({ sources: [{ sourceId: "other", externalId: "1" }] }),
  );

  expect(streams).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

test("rejects with SourceUnavailableError when no URL works", async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error("network down"));
  const provider = new RojadirectaProvider({
    urls: ["https://a.example/", "https://b.example/"],
    fetcher,
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
});

test("honors an already aborted signal", async () => {
  const controller = new AbortController();
  const reason = new Error("aborted");
  controller.abort(reason);
  const fetcher = vi.fn();
  const provider = new RojadirectaProvider({ urls: [SHELL_URL], fetcher });

  await expect(
    provider.listEvents(WIDE_RANGE, { signal: controller.signal }),
  ).rejects.toBe(reason);
  expect(fetcher).not.toHaveBeenCalled();
});
