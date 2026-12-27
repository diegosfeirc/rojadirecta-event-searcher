import type { SportsEvent } from "../../src/domain/SportsEvent.ts";
import type { Stream } from "../../src/domain/Stream.ts";

/** A valid match; each test replaces only the fields it is about. */
export const buildEvent = (
  overrides: Partial<SportsEvent> = {},
): SportsEvent => ({
  id: "site-a:albany-syracuse-2026-12-12",
  sport: "football",
  title: "Albany - Syracuse",
  teams: ["Albany", "Syracuse"],
  league: "Friendly",
  startsAt: new Date("2026-12-12T15:00:00Z"),
  sources: [{ sourceId: "site-a", externalId: "albany-syracuse-2026-12-12" }],
  ...overrides,
});

/** A valid stream; each test replaces only the fields it is about. */
export const buildStream = (overrides: Partial<Stream> = {}): Stream => ({
  url: "https://stream.test/live.m3u8",
  sourceId: "site-a",
  type: "m3u8",
  ...overrides,
});
