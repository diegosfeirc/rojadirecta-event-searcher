import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { FutbolparapobresProvider } from "../../../src/sources/futbolparapobres/FutbolparapobresProvider.ts";

const fixture = new Uint8Array(
  readFileSync(new URL("./fixtures/agenda.html", import.meta.url)),
);

const BASE_URL =
  "https://www.futbolparapobres.com/2026/10/agenda-deportiva_01115862884.html";
const WIDE_RANGE = {
  from: new Date("2026-12-31T00:00:00Z"),
  to: new Date("2027-01-02T00:00:00Z"),
};

test("parses raw agenda HTML across year rollover without executing JS redirects", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({ url, body: fixture, contentType: "text/html" }),
  );
  const provider = new FutbolparapobresProvider({
    urls: [BASE_URL],
    fetcher,
    referenceDate: new Date("2026-12-31T22:00:00Z"),
  });

  const events = await provider.listEvents(WIDE_RANGE);
  expect(events).toHaveLength(6);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("futbolparapobres");
  }

  const spurs = events.find((e) => e.title === "Spurs vs Hornets");
  expect(spurs?.sport).toBe("basketball");
  expect(spurs?.league).toBe("NBA");
  expect(spurs?.startsAt.toISOString()).toBe("2026-12-31T18:00:00.000Z");

  const millwall = events.find((e) => e.title === "Millwall vs Wolves");
  expect(millwall?.startsAt.toISOString()).toBe("2027-01-01T12:30:00.000Z");

  const streams = await provider.getStreams(spurs!);
  expect(streams).toHaveLength(1);
  expect(streamSchema.safeParse(streams[0]).success).toBe(true);
  expect(streams[0]?.url).toBe(
    "https://fppdirectostv.blogspot.com/2026/12/spurs-vs-hornets.html",
  );
});
