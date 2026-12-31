import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { Stream2watchProvider } from "../../../src/sources/stream2watch/Stream2watchProvider.ts";

const readFixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("parses stream2watch HTML match cards fixture", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({
      url,
      body: readFixture("stream2watch.html"),
      contentType: "text/html",
    }),
  );
  const provider = new Stream2watchProvider({
    urls: ["https://stream2watch.sbs/"],
    fetcher,
  });

  const events = await provider.listEvents(WIDE_RANGE);
  expect(events).toHaveLength(3);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("stream2watch");
  }
  const den = events.find((e) => e.title.includes("Denver Nuggets"));
  expect(den?.sport).toBe("basketball");
  expect(den?.league).toBe("NBA");

  const streams = await provider.getStreams(den!);
  expect(streams).toHaveLength(1);
  expect(streamSchema.safeParse(streams[0]).success).toBe(true);
  expect(streams[0]?.url).toContain("https://stream2watch.sbs/event?");
});

test("parses PPV JSON fixture, skips 24/7 channels, and extracts substreams", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({
      url,
      body: readFixture("ppv-streams.json"),
      contentType: "application/json",
    }),
  );
  const provider = new Stream2watchProvider({
    urls: ["https://api.ppv.st/api/streams"],
    fetcher,
  });

  const events = await provider.listEvents(WIDE_RANGE);
  // NFL Network (always_live: 1) must be excluded.
  expect(events).toHaveLength(2);
  expect(events.some((e) => e.title.includes("NFL Network"))).toBe(false);

  const bucks = events.find((e) => e.title.includes("Milwaukee Bucks"));
  expect(bucks?.startsAt.toISOString()).toBe("2026-12-31T20:00:00.000Z");
  const streams = await provider.getStreams(bucks!);
  expect(streams.length).toBeGreaterThanOrEqual(2);
  for (const stream of streams) {
    expect(streamSchema.safeParse(stream).success).toBe(true);
  }
});
