import { expect, test } from "vitest";
import { AgendaDay } from "../../src/scraping/AgendaDay.ts";

/** The starts that one block of an agenda of Santiago (UTC-3 in December) gives. */
const startsOf = (day: string, clocks: readonly string[]) => {
  const block = new AgendaDay(day, "America/Santiago");
  return clocks.map((clock) => block.startOf(clock)?.toISOString());
};

test("moves to the next day when the times go past midnight", () => {
  expect(
    startsOf("2026-12-29", ["15:00", "23:40", "00:00", "00:30"]),
  ).toStrictEqual([
    "2026-12-29T18:00:00.000Z",
    "2026-12-30T02:40:00.000Z",
    "2026-12-30T03:00:00.000Z",
    "2026-12-30T03:30:00.000Z",
  ]);
});

test("stays in the day when a row is only a bit out of order", () => {
  expect(startsOf("2026-12-29", ["21:00", "16:00"])).toStrictEqual([
    "2026-12-30T00:00:00.000Z",
    "2026-12-29T19:00:00.000Z",
  ]);
});

test("moves only once in the same block", () => {
  expect(
    startsOf("2026-12-29", ["23:00", "00:00", "23:00", "00:00"]),
  ).toStrictEqual([
    "2026-12-30T02:00:00.000Z",
    "2026-12-30T03:00:00.000Z",
    "2026-12-31T02:00:00.000Z",
    "2026-12-30T03:00:00.000Z",
  ]);
});

test.each(["", "soon", "25:00", "9.30"])("gives nothing for %j", (clock) => {
  expect(startsOf("2026-12-29", [clock])).toStrictEqual([undefined]);
});

test("a time that does not exist moves no other row", () => {
  expect(startsOf("2026-12-29", ["25:00", "09:00"])).toStrictEqual([
    undefined,
    "2026-12-29T12:00:00.000Z",
  ]);
});

test("gives nothing in a day that does not exist", () => {
  expect(startsOf("2026-02-31", ["15:00"])).toStrictEqual([undefined]);
});
