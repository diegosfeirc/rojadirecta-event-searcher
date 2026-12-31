import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { TiroalpaloProvider } from "../../../src/sources/tiroalpalo/TiroalpaloProvider.ts";

const fixture = new Uint8Array(
  readFileSync(new URL("./fixtures/directo.html", import.meta.url)),
);

const BASE_URL = "https://tiroalpaloffic.net/directo";
const WIDE_RANGE = {
  from: new Date("2026-12-30T00:00:00Z"),
  to: new Date("2027-01-02T00:00:00Z"),
};

test("parses timed events from tiroalpalo fixture and skips untimed roundups", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({ url, body: fixture, contentType: "text/html" }),
  );
  const provider = new TiroalpaloProvider({
    urls: [BASE_URL],
    fetcher,
    referenceDate: new Date("2026-12-31T22:00:00Z"),
  });

  const events = await provider.listEvents(WIDE_RANGE);
  expect(events).toHaveLength(2);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("tiroalpalo");
  }

  const croatia = events.find((e) => e.title === "Croacia - Kazajistán");
  expect(croatia?.sport).toBe("tennis");
  // 2026-12-31T03:00 Europe/Madrid (CET = UTC+1) -> 02:00Z
  expect(croatia?.startsAt.toISOString()).toBe("2026-12-31T02:00:00.000Z");

  const streams = await provider.getStreams(croatia!);
  expect(streams).toHaveLength(1);
  expect(streamSchema.safeParse(streams[0]).success).toBe(true);
  expect(streams[0]?.url).toBe(
    "https://tiroalpaloffic.net/tenis/united-cup-2025/croacia-kazajistan-jornada1-2027",
  );
});
