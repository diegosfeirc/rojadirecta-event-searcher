import { expect, test, vi } from "vitest";
import { mergeEvents } from "../../src/aggregator/mergeEvents.ts";
import type { SportsEvent } from "../../src/domain/SportsEvent.ts";
import { buildEvent } from "../support/domainFixtures.ts";

/** The same match for everyone, as one source lists it. */
const listing = (
  sourceId: string,
  overrides: Partial<SportsEvent> = {},
  externalId = "1",
) =>
  buildEvent({
    id: `${sourceId}:${externalId}`,
    sources: [{ sourceId, externalId }],
    ...overrides,
  });
const at = (time: string) => new Date(`2026-12-12T${time}:00Z`);
const idsOf = (events: SportsEvent[]) => events.map(({ id }) => id);
const sourcesOf = (events: SportsEvent[]) =>
  events.map(({ sources }) =>
    sources.map(({ sourceId, externalId }) => `${sourceId}:${externalId}`),
  );

test("has nothing to merge without events", () => {
  expect(mergeEvents([])).toEqual([]);
});

test("keeps the event of the first source and adds the other sources", () => {
  const first = listing("site-a", { title: "Albany - Syracuse" });
  const second = listing("site-b", {
    title: "Syracuse vs Albany",
    teams: ["Syracuse", "Albany"],
    league: "Cup",
    startsAt: at("15:10"),
  });

  expect(mergeEvents([first, second])).toEqual([
    { ...first, sources: [...first.sources, ...second.sources] },
  ]);
  expect(mergeEvents([second, first])).toEqual([
    { ...second, sources: [...second.sources, ...first.sources] },
  ]);
});

test("completes the missing fields with the first source that has them", () => {
  const bare = listing("site-a", { teams: undefined, league: undefined });
  const withLeague = listing("site-b", { teams: undefined, league: "Cup" });
  const complete = listing("site-c", { league: "Friendly" });

  expect(mergeEvents([bare, withLeague, complete])).toMatchObject([
    { id: "site-a:1", league: "Cup", teams: ["Albany", "Syracuse"] },
  ]);
});

test("takes a missing league together with its country", () => {
  const bare = listing("site-a", {
    league: undefined,
    leagueCountry: undefined,
  });
  const german = listing("site-b", {
    league: "Bundesliga",
    leagueCountry: "DE",
  });
  const austrian = listing("site-c", {
    league: "Bundesliga",
    leagueCountry: "AT",
  });
  const rule = () => true;

  expect(mergeEvents([bare, german, austrian], rule)).toMatchObject([
    { id: "site-a:1", league: "Bundesliga", leagueCountry: "DE" },
  ]);
});

test("never gives a league the country of another source", () => {
  const withoutCountry = listing("site-a", { league: "Cup" });
  const withCountry = listing("site-b", { league: "Cup", leagueCountry: "CL" });

  const [merged] = mergeEvents([withoutCountry, withCountry]);

  expect(merged?.sources).toHaveLength(2);
  expect(merged?.league).toBe("Cup");
  expect(merged?.leagueCountry).toBeUndefined();
});

test("does not change the events it receives", () => {
  const events = [
    listing("site-a", { league: undefined, startsAt: at("15:10") }),
    listing("site-b"),
  ];
  const before = structuredClone(events);

  mergeEvents(events);

  expect(events).toEqual(before);
});

test("does not repeat a source that both events have", () => {
  const first = listing("site-a", {
    sources: [
      { sourceId: "site-a", externalId: "1" },
      { sourceId: "site-b", externalId: "1" },
    ],
  });

  expect(sourcesOf(mergeEvents([first, listing("site-b")]))).toEqual([
    ["site-a:1", "site-b:1"],
  ]);
});

test("does not chain events that start further and further away", () => {
  const events = [
    listing("site-a", { startsAt: at("20:00") }),
    listing("site-b", { startsAt: at("20:20") }),
    listing("site-c", { startsAt: at("20:40") }),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([
    ["site-a:1", "site-b:1"],
    ["site-c:1"],
  ]);
});

test("compares with the first listing, not with the fields added later", () => {
  const events = [
    listing("site-a", { teams: undefined, title: "Final" }),
    listing("site-b", { title: "Final" }),
    listing("site-c", { title: "Albany - Syracuse" }),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([
    ["site-a:1", "site-b:1"],
    ["site-c:1"],
  ]);
});

test("joins the matching event that starts closest", () => {
  const events = [
    listing("site-a", { startsAt: at("20:00") }, "early"),
    listing("site-a", { startsAt: at("20:40") }, "late"),
    listing("site-b", { startsAt: at("20:25") }),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([
    ["site-a:early"],
    ["site-a:late", "site-b:1"],
  ]);
});

test("joins the first event when two are equally close", () => {
  const events = [
    listing("site-a", { startsAt: at("20:40") }, "late"),
    listing("site-a", { startsAt: at("20:00") }, "early"),
    listing("site-b", { startsAt: at("20:20") }),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([
    ["site-a:early"],
    ["site-a:late", "site-b:1"],
  ]);
});

test("keeps two events of one source apart unless they share the externalId", () => {
  expect(
    idsOf(
      mergeEvents([listing("site-a", {}, "1"), listing("site-a", {}, "2")]),
    ),
  ).toEqual(["site-a:1", "site-a:2"]);
  expect(
    idsOf(
      mergeEvents([listing("site-a", {}, "1"), listing("site-a", {}, "1")]),
    ),
  ).toEqual(["site-a:1"]);
});

test("keeps one event per externalId, even when its data changed", () => {
  const events = [
    listing("site-a", { startsAt: at("15:00") }),
    listing("site-a", {
      startsAt: at("15:45"),
      teams: ["Albany FC", "Boston"],
    }),
  ];

  expect(mergeEvents(events)).toEqual([events[0]]);
});

test("prefers the event with the same externalId to a closer one", () => {
  const events = [
    listing("site-a", { startsAt: at("20:00") }, "1"),
    listing("site-a", { startsAt: at("20:40") }, "2"),
    listing("site-a", { startsAt: at("20:40") }, "1"),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([["site-a:1"], ["site-a:2"]]);
});

test("remembers the sources that joined a group later", () => {
  const events = [
    listing("site-a"),
    listing("site-b", {}, "1"),
    listing("site-b", {}, "2"),
  ];

  expect(sourcesOf(mergeEvents(events))).toEqual([
    ["site-a:1", "site-b:1"],
    ["site-b:2"],
  ]);
});

test("sorts by start time and keeps the source order when tied", () => {
  const events = [
    listing("site-a", { title: "Late", startsAt: at("21:00") }, "late"),
    listing("site-a", { startsAt: at("18:00") }, "tied-1"),
    listing("site-a", { startsAt: at("18:00") }, "tied-2"),
    listing("site-b", { sport: "tennis", startsAt: at("12:00") }, "early"),
  ];

  expect(idsOf(mergeEvents(events))).toEqual([
    "site-b:early",
    "site-a:tied-1",
    "site-a:tied-2",
    "site-a:late",
  ]);
});

test("uses the rule it is given", () => {
  const events = [
    listing("site-a", { teams: ["Albany", "Syracuse"] }),
    listing("site-b", { teams: ["Boston", "Utica"] }),
  ];
  const rule = vi.fn(() => true);

  expect(mergeEvents(events)).toHaveLength(2);
  expect(mergeEvents(events, rule)).toHaveLength(1);
  expect(rule).toHaveBeenCalledWith(events[0], events[1]);
});
