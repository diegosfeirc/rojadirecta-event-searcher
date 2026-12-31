import { afterEach, expect, test, vi } from "vitest";
import {
  CHILE_TIME_ZONE,
  chileDay,
  formatChileTime,
} from "../../src/time/chileTime.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("names the time zone of continental Chile", () => {
  expect(CHILE_TIME_ZONE).toBe("America/Santiago");
});

test.for<[string, string, string, string]>([
  ["summer, 3 hours behind", "2026-12-12T17:30:00Z", "14:30", "2026-12-12"],
  ["winter, 4 hours behind", "2026-07-12T17:30:00Z", "13:30", "2026-07-12"],
  ["midnight", "2026-12-12T03:00:00Z", "00:00", "2026-12-12"],
  ["the minute before midnight", "2026-12-12T02:59:00Z", "23:59", "2026-12-11"],
  ["the last night of a year", "2027-01-01T01:00:00Z", "22:00", "2026-12-31"],
  // The clock jumps from 00:00 to 01:00 on September 6, so that day starts at 01:00.
  [
    "the minute before summer time",
    "2026-09-06T03:59:00Z",
    "23:59",
    "2026-09-05",
  ],
  [
    "the first minute of summer time",
    "2026-09-06T04:00:00Z",
    "01:00",
    "2026-09-06",
  ],
  // The clock goes back from 24:00 to 23:00 on April 4, so 23:30 happens twice.
  [
    "23:30 before the change to winter time",
    "2026-04-05T02:30:00Z",
    "23:30",
    "2026-04-04",
  ],
  [
    "23:30 after the change to winter time",
    "2026-04-05T03:30:00Z",
    "23:30",
    "2026-04-04",
  ],
])("shows %s", ([, instant, time, day]) => {
  const date = new Date(instant);

  expect(formatChileTime(date)).toBe(time);
  expect(chileDay(date)).toBe(day);
});

test.for(["Asia/Tokyo", "UTC"])(
  "does not depend on the time zone of the machine: %s",
  (machine) => {
    vi.stubEnv("TZ", machine);
    const date = new Date("2026-12-12T02:59:00Z");

    expect(formatChileTime(date)).toBe("23:59");
    expect(chileDay(date)).toBe("2026-12-11");
  },
);
