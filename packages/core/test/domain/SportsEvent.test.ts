import { expect, test } from "vitest";
import {
  createEventId,
  sportsEventSchema,
} from "../../src/domain/SportsEvent.ts";
import { buildEvent } from "../support/domainFixtures.ts";

test("accepts a match", () => {
  const event = buildEvent();

  expect(sportsEventSchema.parse(event)).toEqual(event);
});

test("accepts an event without teams or league", () => {
  const event = {
    id: "site-a:ufc-prelims",
    sport: "mma",
    title: "UFC Fight Night (Preliminaries)",
    startsAt: new Date("2026-12-12T15:00:00Z"),
    sources: [{ sourceId: "site-a", externalId: "ufc-prelims" }],
  };

  expect(sportsEventSchema.parse(event)).toEqual(event);
});

test("accepts several references of the same source", () => {
  const event = buildEvent({
    sources: [
      { sourceId: "site-a", externalId: "1" },
      { sourceId: "site-a", externalId: "2" },
      { sourceId: "site-b", externalId: "x" },
    ],
  });

  expect(sportsEventSchema.parse(event).sources).toHaveLength(3);
});

test.for(["CL", "DE", "GB-ENG", "GB-SCT", "GB-WLS", "GB-NIR"])(
  "accepts the league country %s",
  (leagueCountry) => {
    expect(
      sportsEventSchema.parse(buildEvent({ leagueCountry })),
    ).toMatchObject({ leagueCountry });
  },
);

test("trims the text fields", () => {
  const event = sportsEventSchema.parse(
    buildEvent({
      title: "  Albany - Syracuse ",
      league: " Friendly ",
      teams: [" Albany", "Syracuse  "],
      sources: [{ sourceId: "site-a", externalId: " 42 " }],
    }),
  );

  expect(event).toMatchObject({
    title: "Albany - Syracuse",
    league: "Friendly",
    teams: ["Albany", "Syracuse"],
    sources: [{ externalId: "42" }],
  });
});

test.each([
  ["an id without its source", { id: "42" }],
  ["no sources", { sources: [] }],
  ["an invalid date", { startsAt: new Date("not a date") }],
  ["a date as text", { startsAt: "2026-12-12T15:00" }],
  ["a blank title", { title: "   " }],
  ["a single team", { teams: ["Albany"] }],
  ["three teams", { teams: ["Albany", "Syracuse", "Utica"] }],
  ["a blank team", { teams: ["Albany", " "] }],
  ["a blank league", { league: "" }],
  ["a country in lower case", { leagueCountry: "cl" }],
  ["the name of a country", { leagueCountry: "Chile" }],
  ["a country of three letters", { leagueCountry: "CHI" }],
  ["a region that is not of the United Kingdom", { leagueCountry: "CL-RM" }],
  ["another region of the United Kingdom", { leagueCountry: "GB-LND" }],
  ["a sport outside the list", { sport: "curling" }],
  [
    "a source id with a colon",
    {
      sources: [{ sourceId: "site:a", externalId: "1" }],
    },
  ],
  [
    "a source id in capitals",
    {
      sources: [{ sourceId: "Site-A", externalId: "1" }],
    },
  ],
  [
    "a blank external id",
    {
      sources: [{ sourceId: "site-a", externalId: " " }],
    },
  ],
  [
    "an external id of more than 600 characters",
    {
      sources: [{ sourceId: "site-a", externalId: "x".repeat(601) }],
    },
  ],
  [
    "an external id with a NUL character",
    {
      sources: [{ sourceId: "site-a", externalId: "4\0z" }],
    },
  ],
  ["a title with a NUL character", { title: "Albany\0" }],
  ["a team with a NUL character", { teams: ["Albany\0", "Syracuse"] }],
  ["a league with a NUL character", { league: "Friend\0ly" }],
])("rejects %s", (_name, overrides) => {
  const result = sportsEventSchema.safeParse({ ...buildEvent(), ...overrides });

  expect(result.success).toBe(false);
});

test("accepts an external id of 600 characters", () => {
  const event = buildEvent({
    sources: [{ sourceId: "site-a", externalId: "x".repeat(600) }],
  });

  expect(sportsEventSchema.safeParse(event).success).toBe(true);
});

test("createEventId tells apart two sources with the same external id", () => {
  const a = createEventId({ sourceId: "site-a", externalId: "42" });
  const b = createEventId({ sourceId: "site-b", externalId: "42" });

  expect(a).toBe("site-a:42");
  expect(a).not.toBe(b);
});

test("stores the start in UTC", () => {
  const event = sportsEventSchema.parse(
    buildEvent({ startsAt: new Date("2026-12-12T15:00:00+01:00") }),
  );

  expect(JSON.parse(JSON.stringify(event))).toMatchObject({
    startsAt: "2026-12-12T14:00:00.000Z",
  });
});
