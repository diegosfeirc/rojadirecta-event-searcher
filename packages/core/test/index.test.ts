import { expect, test, vi } from "vitest";

// The root entry is for code that only needs the model, so reaching Playwright
// from it would make that code pay for a browser it never opens.
vi.mock("playwright", () => {
  throw new Error("The root entry loaded playwright.");
});

test("the root entry exports the domain, the aggregator, the ranking, the search, the times and the errors, and loads without Playwright", async () => {
  const core = await import("../src/index.ts");

  expect(Object.keys(core).sort()).toEqual([
    "CHILE_TIME_ZONE",
    "ConfigError",
    "SourceAggregator",
    "SourceTimeoutError",
    "chileDay",
    "createEventId",
    "createSameEventRule",
    "describeFailure",
    "formatChileTime",
    "normalizeLeague",
    "parseSourceTime",
    "rankStreams",
    "scoreStream",
    "scoringPreferencesSchema",
    "searchEvents",
    "sourceIdSchema",
    "sourceReferenceSchema",
    "sportSchema",
    "sportsEventSchema",
    "streamSchema",
    "streamTypeSchema",
  ]);
});
