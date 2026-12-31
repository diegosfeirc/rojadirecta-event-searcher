import { afterEach, expect, test, vi } from "vitest";
import { parseSourceTime } from "../../src/time/parseSourceTime.ts";

const MADRID = "Europe/Madrid";
const SANTIAGO = "America/Santiago";

afterEach(() => {
  vi.unstubAllEnvs();
});

test.for<[string, string, string, string]>([
  ["winter in Madrid", "2026-12-12T15:00", MADRID, "2026-12-12T14:00:00.000Z"],
  ["summer in Madrid", "2026-07-12T15:00", MADRID, "2026-07-12T13:00:00.000Z"],
  ["with seconds", "2026-12-12T15:00:30", MADRID, "2026-12-12T14:00:30.000Z"],
  [
    "summer in Santiago",
    "2026-12-12T15:00",
    SANTIAGO,
    "2026-12-12T18:00:00.000Z",
  ],
  [
    "winter in Santiago",
    "2026-07-12T15:00",
    SANTIAGO,
    "2026-07-12T19:00:00.000Z",
  ],
  // Madrid jumps from 02:00 to 03:00 on this day, so 02:30 never happens.
  [
    "a skipped time, moved forward",
    "2026-03-29T02:30",
    MADRID,
    "2026-03-29T01:30:00.000Z",
  ],
  // Madrid goes back from 03:00 to 02:00 on this day, so 02:30 happens twice.
  [
    "a repeated time, its first occurrence",
    "2026-10-25T02:30",
    MADRID,
    "2026-10-25T00:30:00.000Z",
  ],
])("reads %s", ([, local, timeZone, expected]) => {
  expect(parseSourceTime(local, timeZone).toISOString()).toBe(expected);
});

test.for(["Asia/Tokyo", "America/Los_Angeles"])(
  "does not depend on the time zone of the machine: %s",
  (machine) => {
    vi.stubEnv("TZ", machine);

    // Proves that the machine really changed, so the next line means something.
    expect(new Date("2026-12-12T15:00").toISOString()).not.toBe(
      "2026-12-12T14:00:00.000Z",
    );
    expect(parseSourceTime("2026-12-12T15:00", MADRID).toISOString()).toBe(
      "2026-12-12T14:00:00.000Z",
    );
  },
);

test.for([
  "2026-12-12T15:00+01:00",
  "2026-12-12T15:00Z",
  "2026-12-12",
  "2026-12-12 15:00",
  "15:00",
  "2026-13-12T15:00",
  "2026-02-30T15:00",
  "2026-12-12T25:00",
  "",
])("rejects %j", (local) => {
  expect(() => parseSourceTime(local, MADRID)).toThrow(RangeError);
});

test("rejects an unknown time zone", () => {
  expect(() => parseSourceTime("2026-12-12T15:00", "Europe/Nowhere")).toThrow(
    RangeError,
  );
});
