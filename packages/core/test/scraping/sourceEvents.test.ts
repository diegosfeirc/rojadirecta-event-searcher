import { expect, test } from "vitest";
import { normalizeLeague } from "../../src/names/normalizeLeague.ts";
import {
  inferYear,
  resolveHttpUrl,
  spanishMonth,
  splitLeague,
  splitTeams,
  toIsoDay,
} from "../../src/scraping/sourceEvents.ts";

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

test.each([
  ["NBA:  Spurs vs\n Hornets ", { league: "NBA", title: "Spurs vs Hornets" }],
  ["Spurs vs Hornets", { title: "Spurs vs Hornets" }],
  ["NBA:", { title: "NBA:" }],
])("splits the league of %j", (label, expected) => {
  expect(splitLeague(label)).toStrictEqual(expected);
});

test.each([
  ["/live", "https://site.test/live"],
  ["https://other.test/a", "https://other.test/a"],
  ["#", undefined],
  ["", undefined],
  [undefined, undefined],
  ["javascript:void(0)", undefined],
  ["https://", undefined],
])("resolves the link %j to %j", (href, expected) => {
  expect(resolveHttpUrl(href, "https://site.test/agenda")).toBe(expected);
});

test("infers the year of a day that is close to New Year", () => {
  const newYearsEve = new Date("2026-12-31T22:00:00Z");
  const newYearsDay = new Date("2027-01-01T12:00:00Z");

  expect(inferYear(1, 1, newYearsEve)).toBe(2027);
  expect(inferYear(12, 31, newYearsDay)).toBe(2026);
});

test("reads a Spanish day", () => {
  expect(spanishMonth("Enero")).toBe(1);
  expect(spanishMonth("Brumario")).toBeUndefined();
  expect(toIsoDay(2027, 1, 9)).toBe("2027-01-09");
});
