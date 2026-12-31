import { describe, expect, test } from "vitest";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import { TeamDirectory, teamDirectory } from "../../src/names/TeamDirectory.ts";

const teamOf = (name: string, sport: Sport) =>
  teamDirectory.find(name, sport).team?.name;

test.for<[string, Sport, string]>([
  ["Blazers", "basketball", "Portland Trail Blazers"],
  ["portland trail blazers", "basketball", "Portland Trail Blazers"],
  ["Pens", "ice-hockey", "Pittsburgh Penguins"],
  ["Commmanders", "american-football", "Washington Commanders"],
  ["Purude", "basketball", "Purdue"],
  ["Duke Blue Devils", "american-football", "Duke"],
  ["U. de Chile", "football", "Universidad de Chile"],
  ["OHiggins", "football", "O'Higgins"],
  ["FC Koln", "football", "1. FC Köln"],
  ["Paris", "football", "Paris FC"],
  ["Paris St. Germain", "football", "Paris Saint-Germain"],
  ["Colo-Colo Femenino", "football", "Colo-Colo"],
])("knows %s in %s", ([name, sport, expected]) => {
  expect(teamOf(name, sport)).toBe(expected);
});

test("keeps the sports apart", () => {
  expect(teamOf("Panthers", "ice-hockey")).toBe("Florida Panthers");
  expect(teamOf("Panthers", "american-football")).toBe("Carolina Panthers");
  expect(teamOf("Panthers", "tennis")).toBeUndefined();
});

test("does not know a team outside the dictionary", () => {
  expect(teamOf("Albany", "football")).toBeUndefined();
});

test("does not choose when an alias means two teams of a sport", () => {
  const directory = new TeamDirectory({
    football: [{ Georgia: [], "Racing Club": ["Racing"] }],
    basketball: [
      { Georgia: ["Georgia Bulldogs"] },
      { "Georgia (country)": ["Georgia"] },
    ],
  });

  expect(directory.find("Georgia", "basketball").team).toBeUndefined();
  expect(directory.find("Georgia Bulldogs", "basketball").team?.name).toBe(
    "Georgia",
  );
  expect(directory.find("Georgia", "football").team?.name).toBe("Georgia");
});

describe("reserve teams", () => {
  test("knows the first team of a reserve team", () => {
    expect(teamDirectory.find("Colo-Colo B", "football")).toMatchObject({
      isReserve: true,
      team: { name: "Colo-Colo" },
    });
    expect(teamDirectory.find("Espanyol B", "football")).toMatchObject({
      isReserve: true,
      words: [{ text: "espanyol" }],
      team: undefined,
    });
  });

  test("knows that Willem II is a first team", () => {
    expect(teamDirectory.find("Willem II", "football")).toMatchObject({
      isReserve: false,
      team: { name: "Willem II" },
    });
  });
});
