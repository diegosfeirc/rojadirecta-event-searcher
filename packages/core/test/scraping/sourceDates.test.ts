import { expect, test } from "vitest";
import {
  inferYear,
  spanishMonth,
  toIsoDay,
} from "../../src/scraping/sourceDates.ts";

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
