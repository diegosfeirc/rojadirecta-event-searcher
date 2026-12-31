import { expect, test } from "vitest";
import { localDay } from "../../src/time/localDay.ts";

test.each([
  ["UTC", "2026-12-31"],
  ["Europe/Madrid", "2027-01-01"],
  ["America/Santiago", "2026-12-31"],
])("the day in %s is %s", (timeZone, expected) => {
  expect(localDay(new Date("2026-12-31T23:30:00Z"), timeZone)).toBe(expected);
});
