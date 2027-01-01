import type {
  SourceReference,
  SourceRun,
  SportsEvent,
  Stream,
} from "@event-searcher/core";

/** When the tests happen: three hours before the match of `buildEvent`. */
export const NOW = new Date("2026-12-12T12:00:00Z");

/** The day of the tests, which holds the match of `buildEvent`. */
export const DAY = {
  from: new Date("2026-12-12T00:00:00Z"),
  to: new Date("2026-12-13T00:00:00Z"),
};

/** An instant of the day of the tests, like `at("15:00")`. */
export const at = (time: string) => new Date(`2026-12-12T${time}:00Z`);

/** References written like `site-a:1`. */
export const refs = (...ids: [string, ...string[]]): SportsEvent["sources"] =>
  ids.map(toReference) as SportsEvent["sources"];

const toReference = (id: string): SourceReference => {
  const colon = id.indexOf(":"); // the external id may have more of them
  return { sourceId: id.slice(0, colon), externalId: id.slice(colon + 1) };
};

/** A valid match; each test replaces only the fields it is about. */
export const buildEvent = (
  overrides: Partial<SportsEvent> = {},
): SportsEvent => ({
  id: "site-a:1",
  sport: "football",
  title: "Albany - Syracuse",
  teams: ["Albany", "Syracuse"],
  league: "Friendly",
  startsAt: at("15:00"),
  sources: refs("site-a:1"),
  ...overrides,
});

/** Another match, which no rule takes for the one of `buildEvent`. */
export const buildOtherEvent = (
  overrides: Partial<SportsEvent> = {},
): SportsEvent =>
  buildEvent({
    id: "site-a:9",
    title: "Boston - Denver",
    teams: ["Boston", "Denver"],
    sources: refs("site-a:9"),
    ...overrides,
  });

/** A valid stream; each test replaces only the fields it is about. */
export const buildStream = (overrides: Partial<Stream> = {}): Stream => ({
  url: "https://stream.test/live.m3u8",
  sourceId: "site-a",
  type: "m3u8",
  ...overrides,
});

export const okRun = (
  sourceId: string,
  counts: { accepted?: number; discarded?: number } = {},
): SourceRun => ({
  sourceId,
  durationMs: 120,
  status: "ok",
  accepted: 1,
  discarded: 0,
  ...counts,
});

export const failedRun = (sourceId: string): SourceRun => ({
  sourceId,
  durationMs: 30_000,
  status: "failed",
  error: new Error("The site is down.\nCall log: a long one"),
});
