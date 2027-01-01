import { expect, test } from "vitest";
import { leaguesBySport } from "../../src/dictionary/leagues.ts";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import {
  findLeague,
  findSportOfLeague,
  normalizeLeague,
  type LeagueName,
} from "../../src/names/normalizeLeague.ts";

test.for<[string, LeagueName, Sport?]>([
  ["Spain Primera Division", { league: "LaLiga", leagueCountry: "ES" }],
  ["Spanish Primera Division", { league: "LaLiga", leagueCountry: "ES" }],
  ["La Liga", { league: "LaLiga", leagueCountry: "ES" }],
  ["Spain LaLiga2", { league: "LaLiga 2", leagueCountry: "ES" }],
  [
    "Chile Primera Division",
    { league: "Primera División", leagueCountry: "CL" },
  ],
  ["Argentina Superliga", { league: "Primera División", leagueCountry: "AR" }],
  [
    "Argentina Liga Profesional",
    { league: "Primera División", leagueCountry: "AR" },
  ],
  [
    "English Premier League",
    { league: "Premier League", leagueCountry: "GB-ENG" },
  ],
  ["Germany Bundesliga", { league: "Bundesliga", leagueCountry: "DE" }],
  ["Austria Bundesliga", { league: "Bundesliga", leagueCountry: "AT" }],
  ["German Bundesliga 3", { league: "3. Liga", leagueCountry: "DE" }],
  [
    "Italy Primavera 1 U20",
    { league: "Primavera 1 sub-20", leagueCountry: "IT" },
  ],
  ["Spain Liga F femenina", { league: "Liga F femenina", leagueCountry: "ES" }],
  [
    "College Football",
    { league: "NCAA", leagueCountry: "US" },
    "american-football",
  ],
  ["College Basketball", { league: "NCAA", leagueCountry: "US" }, "basketball"],
  ["CONMEBOL Libertadores", { league: "Copa Libertadores" }],
  ["CONMEBOL Sudamericana", { league: "Copa Sudamericana" }],
  ["Champions League", { league: "UEFA Champions League" }],
  ["CAF Champions League", { league: "Liga de Campeones de la CAF" }],
  ["Europa League", { league: "UEFA Europa League" }],
  ["Chile Primera B", { league: "Primera B", leagueCountry: "CL" }],
  ["Chile Cup", { league: "Copa Chile", leagueCountry: "CL" }],
  ["Liga AUF Uruguaya", { league: "Primera División", leagueCountry: "UY" }],
  [
    "Paraguay Primera Division",
    { league: "Primera División", leagueCountry: "PY" },
  ],
  ["BJK Cup", { league: "Billie Jean King Cup femenina" }, "tennis"],
  ["Major League Baseball", { league: "MLB", leagueCountry: "US" }, "baseball"],
])("%s is %o", ([league, expected, sport = "football"]) => {
  expect(normalizeLeague({ league }, sport)).toStrictEqual(expected);
});

test.for([
  "Friendly",
  "Primera Division",
  "Serie A",
  "Championship",
  "Premier League",
  "Bundesliga",
  // Only one league of the dictionary has this name, but other countries use it too.
  "Ligue 1",
  // Several countries have one too.
  "Primera B",
  "League Cup",
  // Not the one of UEFA, which is the only one that is also "Champions League".
  "AFC Champions League",
  "UEFA Women's Champions League",
  "Women's Champions League",
  "Women's Super League",
  "LaLiga 3",
  "Ekstraklassa",
])(
  "leaves %s as it is, because it is unknown or of several countries",
  (league) => {
    expect(normalizeLeague({ league }, "football")).toStrictEqual({ league });
  },
);

test("the country tells apart the leagues with one name", () => {
  expect(
    normalizeLeague({ league: "bundesliga", leagueCountry: "DE" }, "football"),
  ).toStrictEqual({ league: "Bundesliga", leagueCountry: "DE" });
  expect(
    findLeague({ league: "Bundesliga", leagueCountry: "DE" }, "football"),
  ).not.toBe(
    findLeague({ league: "Bundesliga", leagueCountry: "AT" }, "football"),
  );
});

test.for<LeagueName>([
  { league: "Bundesliga", leagueCountry: "LU" },
  { league: "Backyard Cup", leagueCountry: "CL" },
  // The name says Spain, so one of the two is wrong and nobody knows which.
  { league: "Spain Primera Division", leagueCountry: "CL" },
])("an unknown league keeps its text and country: %o", (name) => {
  expect(normalizeLeague(name, "football")).toStrictEqual(name);
});

test("a league belongs to its sport", () => {
  const cup = { league: "Davis Cup" };

  expect(normalizeLeague(cup, "football")).toStrictEqual(cup);
  expect(normalizeLeague(cup, "tennis")).toStrictEqual({
    league: "Copa Davis",
  });
  expect(normalizeLeague(cup, "boxing")).toStrictEqual(cup);
});

const everyLeague = Object.entries(leaguesBySport).flatMap(([sport, leagues]) =>
  leagues.map((league) => ({
    sport: sport as Sport,
    label: `${league.name} (${league.country ?? "international"})`,
    ...league,
  })),
);

test.for(everyLeague)(
  "every name of $label in $sport gives that league, also twice",
  ({ sport, name, country, aliases }) => {
    const expected = country
      ? { league: name, leagueCountry: country }
      : { league: name };
    // A name that two leagues claim would stay as it is, so this also finds those.
    for (const alias of aliases) {
      expect(normalizeLeague({ league: alias }, sport)).toStrictEqual(expected);
      expect(
        normalizeLeague({ league: alias, leagueCountry: country }, sport),
      ).toStrictEqual(expected);
    }
    expect(normalizeLeague(expected, sport)).toStrictEqual(expected);
  },
);

test.each<[string, Sport | undefined]>([
  ["LaLiga", "football"],
  ["NBA", "basketball"],
  ["Davis Cup", "tennis"],
  ["NCAA", undefined], // of basketball and of american football
  ["Unknown Cup", undefined],
])("the sport of the league %s is %s", (league, expected) => {
  expect(findSportOfLeague(league)).toBe(expected);
});

test("reads the league of a source that does not say its country", () => {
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
