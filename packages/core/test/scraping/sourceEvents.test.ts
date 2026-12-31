import { expect, test } from "vitest";
import { normalizeLeague } from "../../src/names/normalizeLeague.ts";
import {
  buildExternalId,
  deduplicateSourceEvents,
  splitTeams,
} from "../../src/scraping/sourceEvents.ts";
import { buildEvent } from "../support/domainFixtures.ts";
import { rojadirectaEvents } from "../support/sourceNames.ts";

test("builds a trimmed, stable externalId from name and start time", () => {
  const startsAt = new Date("2026-12-12T14:00:00Z");

  expect(buildExternalId("  Getafe - Atl. Madrid  ", startsAt)).toBe(
    "getafe-atl-madrid-2026-12-12T14:00Z",
  );
});

test("deduplicates Zurich - Grasshopper and Zurich - Grasshoppers from the real source names", () => {
  const pair = rojadirectaEvents.filter(
    (event) =>
      event.title === "Zurich - Grasshopper" ||
      event.title === "Zurich - Grasshoppers",
  );
  expect(pair).toHaveLength(2);

  const deduped = deduplicateSourceEvents(pair);
  expect(deduped).toHaveLength(1);
  expect(deduped[0]?.title).toBe("Zurich - Grasshopper");
});

test("keeps distinct matches in the same league and time", () => {
  const a = buildEvent({
    id: "rojadirecta:a",
    title: "Bears - Saints",
    teams: ["Bears", "Saints"],
    sport: "american-football",
  });
  const b = buildEvent({
    id: "rojadirecta:b",
    title: "Bills - Dolphins",
    teams: ["Bills", "Dolphins"],
    sport: "american-football",
  });

  expect(deduplicateSourceEvents([a, b])).toHaveLength(2);
});

test("keeps raw league text compatible with normalizeLeague without leagueCountry", () => {
  expect(
    normalizeLeague({ league: "Spain Primera Division" }, "football"),
  ).toEqual({
    league: "LaLiga",
    leagueCountry: "ES",
  });
  // A contradicting leagueCountry makes the league unknown to the dictionary.
  expect(
    normalizeLeague(
      { league: "Spain Primera Division", leagueCountry: "CL" },
      "football",
    ),
  ).toEqual({
    league: "Spain Primera Division",
    leagueCountry: "CL",
  });
});

test("splits team titles across supported separators", () => {
  expect(splitTeams("Albany - Syracuse")).toEqual(["Albany", "Syracuse"]);
  expect(splitTeams("Denver Nuggets vs. Minnesota Timberwolves")).toEqual([
    "Denver Nuggets",
    "Minnesota Timberwolves",
  ]);
  expect(splitTeams("USC at Ole Miss")).toBeUndefined();
  expect(splitTeams("USC at Ole Miss", / at /)).toEqual(["USC", "Ole Miss"]);
  expect(splitTeams("F1 GP Qatar Practice 2")).toBeUndefined();
});
