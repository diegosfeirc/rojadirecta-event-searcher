import { expect, test } from "vitest";
import { splitLeague, splitTeams } from "../../src/scraping/sourceTitles.ts";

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
