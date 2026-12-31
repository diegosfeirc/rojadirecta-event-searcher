import { expect, test } from "vitest";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import {
  isCertainlySameTeam,
  isSimilarTeam,
} from "../../src/names/compareTeams.ts";
import { teamDirectory } from "../../src/names/TeamDirectory.ts";

const compare = (
  a: string,
  b: string,
  {
    sport = "football",
    threshold = 0.8,
  }: { sport?: Sport; threshold?: number },
) => {
  const [first, second] = [a, b].map((name) => teamDirectory.find(name, sport));
  if (!first || !second) throw new Error("There are always two names.");
  if (isCertainlySameTeam(first, second)) {
    // Whatever is certain is also similar, or the two answers would contradict.
    expect(isSimilarTeam(first, second, threshold)).toBe(true);
    return "certain";
  }
  return isSimilarTeam(first, second, threshold) ? "similar" : "different";
};

const expectBothWays = (
  [a, b, sport]: [string, string, Sport?],
  expected: string,
) => {
  expect(compare(a, b, { sport })).toBe(expected);
  expect(compare(b, a, { sport })).toBe(expected);
};

test.for<[string, string, Sport?]>([
  ["Albany", "ALBANY FC"],
  ["ColoColo", "Colo-Colo"],
  ["Blazers", "Portland Trail Blazers", "basketball"],
  ["Purude", "Purdue Boilermakers", "basketball"],
  ["U. de Chile", "Universidad de Chile"],
  ["A. Zverev", "Alexander Zverev", "tennis"],
  ["Zverev A.", "Alexander Zverev", "tennis"],
  ["S. Rzeszow", "Stal Rzeszów"],
  ["1. FSV Mainz 05", "FSV Mainz 05"],
  ["Mainz", "1. FSV Mainz 05"],
  ["Hannover", "Hannover 96"],
  ["Heidenheim", "1. FC Heidenheim 1846"],
  ["Widzew Lodz", "Widzew Łódź"],
  ["Espanyol B", "Espanyol II"],
  ["Espanyol (B)", "Espanyol B"],
  ["Willem II", "Willem II"],
  ["Rosenheim 1860 04", "04 Rosenheim 1860"],
])("certainly the same: %s and %s", (pair) => {
  expectBothWays(pair, "certain");
});

test.for<[string, string, Sport?]>([
  ["Albany", "1. FSV Albany 05"],
  ["Utica", "Utica 96"],
  ["Syracuse", "1. FC Syracuse 1846"],
  ["Miss. Valley", "Mississippi Valley", "volleyball"],
  ["Leuven", "OH Leuven"],
  ["Grasshopper", "Grasshoppers"],
  ["Albany", "Albany Forest"],
  // Similar on purpose: only the other team can settle it.
  ["Sparta", "Spartak"],
  ["Willem", "Willem II"],
])("similar: %s and %s", (pair) => {
  expectBothWays(pair, "similar");
});

test.for<[string, string, Sport?]>([
  ["Albany", "Syracuse"],
  ["", "Albany"],
  ["?", "?"],
  ["Michigan", "Michigan State", "basketball"],
  ["Texas", "Texas Tech", "american-football"],
  ["Miss. State", "Missouri State", "basketball"],
  ["Paris", "Paris Saint-Germain"],
  ["U. Catolica", "U. de Chile"],
  ["Al Ahly", "Al Ahli"],
  ["Espanyol", "Espanyol B"],
  ["Espanyol", "Espanyol (II)"],
  ["Colo-Colo", "Colo-Colo B"],
  ["Hannover 96", "Hannover 97"],
  ["Austria", "Australia"],
  ["Al H.", "Al Hilal"],
  ["A. B.", "Albany Boston"],
  // The only equal word is an initial.
  ["A. B.", "A. Boston"],
  // Each word needs its own partner.
  ["Colo Colo", "Colo Boston"],
  ["Inter", "Inter Miami II"],
])("different: %s and %s", (pair) => {
  expectBothWays(pair, "different");
});

test("the threshold decides how alike two spellings must be", () => {
  expect(compare("Kuressaare", "Kuresare", { threshold: 0.8 })).toBe("similar");
  expect(compare("Kuressaare", "Kuresare", { threshold: 0.9 })).toBe(
    "different",
  );
});
