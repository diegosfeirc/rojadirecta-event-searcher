import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { TarjetarojatvProvider } from "../../../src/sources/tarjetarojatv/TarjetarojatvProvider.ts";

const fixture = new Uint8Array(
  readFileSync(new URL("./fixtures/tarjetarojatv.html", import.meta.url)),
);

const BASE_URL = "https://www.tarjetarojatv.bid/";
const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("parses tarjetarojatv event cards and resolves relative stream URLs", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({ url, body: fixture, contentType: "text/html" }),
  );
  const provider = new TarjetarojatvProvider({
    urls: [BASE_URL],
    fetcher,
    referenceDate: new Date("2026-12-31T22:00:00Z"),
  });

  const events = await provider.listEvents(WIDE_RANGE);
  // The other two cards in the fixture show "● EN VIVO" without a clock time.
  expect(events).toHaveLength(1);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("tarjetarojatv");
  }

  const hornets = events.find((e) => e.title.includes("Charlotte Hornets"));
  expect(hornets).toBeDefined();
  expect(hornets?.sport).toBe("basketball");
  expect(hornets?.league).toBe("USA NBA");
  // 2026-12-31 15:00 America/Santiago (-03:00) -> 18:00Z
  expect(hornets?.startsAt.toISOString()).toBe("2026-12-31T18:00:00.000Z");

  const streams = await provider.getStreams(hornets!);
  expect(streams).toHaveLength(2);
  for (const stream of streams) {
    expect(streamSchema.safeParse(stream).success).toBe(true);
    expect(stream.url).toMatch(/^https:\/\/www\.tarjetarojatv\.bid\/stream\?/);
  }
  expect(streams.map((s) => s.language)).toEqual(["en", "es"]);
});

test("rejects with SourceUnavailableError when the page has no event cards", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({
      url,
      body: new TextEncoder().encode("<html><body>empty</body></html>"),
    }),
  );
  const provider = new TarjetarojatvProvider({ urls: [BASE_URL], fetcher });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
});
