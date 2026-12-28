import { expect, test } from "vitest";
import { leaguesBySport } from "../../src/dictionary/leagues.ts";
import { readMarks } from "../../src/names/marks.ts";

const everyLeague = Object.values(leaguesBySport).flat();

test.for(everyLeague)("$name says when it is for women or an age", (league) => {
  for (const text of [league.name, ...league.aliases]) {
    const { women, ages } = readMarks(text);
    // A mark that only the text has would keep that spelling apart from the others.
    if (women) expect(league.women).toBe(true);
    for (const age of ages) expect(age).toBe(league.age);
  }
  const { women, ages } = readMarks(league.name);
  expect(women).toBe(league.women === true);
  expect(ages).toEqual(league.age ? [league.age] : []);
});
