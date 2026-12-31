import { expect, test } from "vitest";
import { americanFootballTeams } from "../../src/dictionary/americanFootballTeams.ts";
import { baseballTeams } from "../../src/dictionary/baseballTeams.ts";
import { basketballTeams } from "../../src/dictionary/basketballTeams.ts";
import { chileanTeams } from "../../src/dictionary/chileanTeams.ts";
import { colleges } from "../../src/dictionary/colleges.ts";
import { countries } from "../../src/dictionary/countries.ts";
import { europeanTeams } from "../../src/dictionary/europeanTeams.ts";
import { iceHockeyTeams } from "../../src/dictionary/iceHockeyTeams.ts";
import { mlsTeams } from "../../src/dictionary/mlsTeams.ts";
import { teamsBySport, type TeamAliases } from "../../src/dictionary/teams.ts";
import { parseName } from "../../src/names/parseName.ts";
import { joinWords } from "../../src/names/words.ts";

/** Names that two teams of a sport really share, as `sport: name`. */
const SHARED_NAMES = [
  // The clubs of Liverpool and Viña del Mar.
  "football: Everton",
  // The college and the country.
  "basketball: Georgia",
];

/** What every spelling of a name has in common. */
const toKey = (name: string) => {
  const { words, reserveMark } = parseName(name);
  return joinWords(words) + reserveMark;
};

test("no name means two teams of the same sport", () => {
  const shared = Object.entries(teamsBySport).flatMap(([sport, lists]) => {
    const owners = new Map<string, readonly string[]>();
    return lists.flatMap((list) =>
      Object.entries(list).flatMap(([team, aliases]) =>
        [team, ...aliases]
          .filter((name) => {
            const owner = owners.get(toKey(name));
            // The list itself, because a college and a country can have one name.
            owners.set(toKey(name), aliases);
            return owner !== undefined && owner !== aliases;
          })
          .map((name) => `${sport}: ${name}`),
      ),
    );
  });

  expect(shared).toEqual(SHARED_NAMES);
});

test("no alias repeats a name of its team", () => {
  const repeated = Object.values(teamsBySport)
    .flat()
    .flatMap((list) => Object.entries(list))
    .filter(([team, aliases]) => {
      const keys = [team, ...aliases].map(toKey);
      return new Set(keys).size < keys.length;
    })
    .map(([team]) => team);

  expect(repeated).toEqual([]);
});

test.for<[string, TeamAliases, number]>([
  ["the NBA", basketballTeams, 30],
  ["the NHL", iceHockeyTeams, 32],
  ["the NFL", americanFootballTeams, 32],
  ["the MLB", baseballTeams, 30],
  ["the MLS", mlsTeams, 30],
  ["the NCAA Division I", colleges, 365],
  ["the two divisions of Chile", chileanTeams, 32],
  // 20 of England, Spain and Italy, 18 of France, and two divisions of 18 of Germany.
  ["the big leagues of Europe", europeanTeams, 114],
  ["FIFA, Great Britain and the West Indies", countries, 213],
])("has every team of %s", ([, teams, count]) => {
  expect(Object.keys(teams)).toHaveLength(count);
});
