import { expect, test } from "vitest";
import { leaguesBySport } from "../../src/dictionary/leagues.ts";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import { normalizeLeague } from "../../src/names/normalizeLeague.ts";

test.for<[string, string, Sport?]>([
  ["Spain Primera Division", "LaLiga"],
  ["Spanish Primera Division", "LaLiga"],
  ["La Liga", "LaLiga"],
  ["Spain LaLiga 2", "LaLiga 2"],
  ["Spain LaLiga2", "LaLiga 2"],
  ["Chile Primera Division", "Primera División de Chile"],
  ["Argentina Superliga", "Primera División de Argentina"],
  ["Argentina Liga Profesional", "Primera División de Argentina"],
  ["German Bundesliga 3", "3. Liga de Alemania"],
  ["Germany 3. Liga", "3. Liga de Alemania"],
  ["Italy Primavera 1 U20", "Primavera 1 sub-20 de Italia"],
  ["Spain Liga F femenina", "Liga F femenina"],
  ["College Football", "NCAA", "american-football"],
  ["College Basketball", "NCAA", "basketball"],
])("%s is %s", ([league, expected, sport = "football"]) => {
  expect(normalizeLeague(league, sport)).toBe(expected);
});

test.for([
  "Friendly",
  "Primera Division",
  "Serie A",
  "Championship",
  "Premier League",
  "Women's Super League",
  "LaLiga 3",
  "Ekstraklassa",
])(
  "leaves %s as it is, because it is unknown or of several countries",
  (league) => {
    expect(normalizeLeague(league, "football")).toBe(league);
  },
);

test("a league belongs to its sport", () => {
  expect(normalizeLeague("Davis Cup", "football")).toBe("Davis Cup");
  expect(normalizeLeague("Davis Cup", "tennis")).toBe("Copa Davis");
  expect(normalizeLeague("Davis Cup", "boxing")).toBe("Davis Cup");
});

const everyLeague = Object.entries(leaguesBySport).flatMap(([sport, leagues]) =>
  leagues.map((league) => ({ sport: sport as Sport, ...league })),
);

test.for(everyLeague)(
  "every name of $name in $sport gives that name, also twice",
  ({ sport, name, aliases }) => {
    // A name that two leagues claim would stay as it is, so this also finds those.
    for (const alias of [name, ...aliases]) {
      const once = normalizeLeague(alias, sport);
      expect(once).toBe(name);
      expect(normalizeLeague(once, sport)).toBe(once);
    }
  },
);
