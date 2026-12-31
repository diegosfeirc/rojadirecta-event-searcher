import { expect, test } from "vitest";
import { teamsBySport } from "../../src/dictionary/teams.ts";
import { parseName } from "../../src/names/parseName.ts";
import { joinWords } from "../../src/names/words.ts";

/** Names that two teams of a sport really share, as `sport: name`. */
const SHARED_NAMES: string[] = [];

test("no name means two teams of the same sport", () => {
  const shared = Object.entries(teamsBySport).flatMap(([sport, lists]) => {
    const owners = new Map<string, string>();
    return lists
      .flatMap((list) =>
        Object.entries(list).flatMap(([team, aliases]) =>
          [team, ...aliases].filter((name) => {
            const { words, reserveMark } = parseName(name);
            const key = joinWords(words) + reserveMark;
            const owner = owners.get(key);
            owners.set(key, team);
            return owner !== undefined && owner !== team;
          }),
        ),
      )
      .map((name) => `${sport}: ${name}`);
  });

  expect(shared).toEqual(SHARED_NAMES);
});

test("has the teams of the leagues it covers", () => {
  const sizes = Object.fromEntries(
    Object.entries(teamsBySport).map(([sport, [first = {}]]) => [
      sport,
      Object.keys(first).length,
    ]),
  );

  expect(sizes).toMatchObject({
    basketball: 30,
    "ice-hockey": 32,
    "american-football": 32,
  });
});
