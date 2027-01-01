import { expect, test } from "vitest";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import { mapSport } from "../../src/scraping/sourceSport.ts";

test.each<[string, Sport]>([
  ["American Football", "american-football"],
  ["american-football", "american-football"],
  ["futbol-americano", "american-football"],
  ["Fútbol", "football"],
  ["Australian Football", "other"],
  ["Futsal", "other"],
  ["Baloncesto", "basketball"],
  ["NHL Hockey", "ice-hockey"],
  ["NCAA Baseball", "baseball"],
  ["Motorsports", "motorsport"],
  ["Motor Sports", "motorsport"],
  ["NASCAR Cup Series", "motorsport"],
  ["Formula-1", "motorsport"],
  ["BOX", "boxing"],
  ["UFC", "mma"],
  ["Something new", "other"],
])("reads %j as %s", (label, sport) => {
  expect(mapSport([label])).toBe(sport);
});

test("knows the sport of a league that does not name it", () => {
  expect(mapSport(["LaLiga"])).toBe("football");
  expect(mapSport(["Major League Baseball"])).toBe("baseball");
});

test("a specific word wins over the generic football of another label", () => {
  expect(mapSport(["Football", "NFL"])).toBe("american-football");
});

test.each(["Championship", undefined])(
  "uses the sport of the site when %j says nothing",
  (label) => {
    expect(mapSport([label], "football")).toBe("football");
    expect(mapSport([label])).toBe("other");
  },
);

test.each(["WWE", "Darts", "Dardos", "Ciclismo", "NCAA"])(
  "never takes %s for the sport of the site",
  (label) => {
    expect(mapSport([label], "football")).toBe("other");
  },
);
