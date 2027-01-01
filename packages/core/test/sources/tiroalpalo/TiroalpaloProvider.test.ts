import { expect, test } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { TiroalpaloProvider } from "../../../src/sources/tiroalpalo/TiroalpaloProvider.ts";
import {
  findByTitle,
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const BASE_URL = "https://tiroalpaloffic.net/directo";

/** The real list on 2026-12-31. Its two matches are played on January 1. */
const fixture = readFixture(import.meta.url, "directo.html");

const createProvider = (page: string | Uint8Array, now: string) =>
  new TiroalpaloProvider({
    urls: [BASE_URL],
    fetcher: servePages({ [BASE_URL]: page }),
    now: () => new Date(now),
  });

const listWith = (title: string, href = "/futbol/copa/a-b") =>
  `<ul><li class="list-group-item"><h3><a href="${href}">${title}</a></h3></li></ul>`;

test("parses timed events from tiroalpalo fixture and skips untimed roundups", async () => {
  const provider = createProvider(fixture, "2026-12-31T23:27:44Z");

  const events = await provider.listEvents(WIDE_RANGE);
  expect(events).toHaveLength(2);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
    expect(event.sources[0].sourceId).toBe("tiroalpalo");
  }

  const croatia = findByTitle(events, "Croacia - Kazajistán");
  expect(croatia.sport).toBe("tennis");
  expect(croatia.league).toBe("United Cup");
  expect(croatia.teams).toEqual(["Croacia", "Kazajistán"]);

  const streams = await provider.getStreams(croatia);
  expect(streams).toHaveLength(1);
  expect(streamSchema.safeParse(streams[0]).success).toBe(true);
  expect(streams[0]?.url).toBe(
    "https://tiroalpaloffic.net/tenis/united-cup-2025/croacia-kazajistan-jornada1-2027",
  );
});

// Madrid is one hour ahead of UTC in winter.
test.each([
  {
    clock: "00:14 of January 1",
    now: "2026-12-31T23:14:00Z",
    starts: ["2027-01-01T02:00:00.000Z", "2027-01-01T09:00:00.000Z"],
  },
  {
    clock: "9:00, six hours after the first match",
    now: "2027-01-01T08:00:00Z",
    starts: ["2027-01-01T09:00:00.000Z"],
  },
  {
    clock: "14:00, eleven hours after the first match",
    now: "2027-01-01T13:00:00Z",
    starts: ["2027-01-01T09:00:00.000Z"],
  },
  {
    clock: "7:00, with the first match still on",
    now: "2027-01-01T06:00:00Z",
    starts: ["2027-01-01T02:00:00.000Z", "2027-01-01T09:00:00.000Z"],
  },
  {
    clock: "23:30 of the day before",
    now: "2026-12-31T22:30:00Z",
    starts: ["2027-01-01T02:00:00.000Z", "2027-01-01T09:00:00.000Z"],
  },
])("finds the day of the matches at $clock", async ({ now, starts }) => {
  const events = await createProvider(fixture, now).listEvents(WIDE_RANGE);

  expect(events.map(({ startsAt }) => startsAt.toISOString())).toEqual(starts);
});

test("a date in the title is not a time", async () => {
  const provider = createProvider(
    listWith("NBA 31.12.2026 | DIRECTO"),
    "2026-12-31T12:00:00Z",
  );

  expect(await provider.listEvents(WIDE_RANGE)).toEqual([]);
});

test("a match that started before midnight is of yesterday", async () => {
  const [event] = await createProvider(
    listWith("A - B (23:30)"),
    "2026-12-31T23:14:00Z",
  ).listEvents(WIDE_RANGE);

  expect(event?.startsAt.toISOString()).toBe("2026-12-31T22:30:00.000Z");
});

test.each(["/futbol/copa/sheffield-boxing", "/futbol/copa/sheffield-boxing/"])(
  "reads the sport from the sections of %s, not from the match",
  async (href) => {
    const [event] = await createProvider(
      listWith("Sheffield - Motor (20:00)", href),
      "2026-12-31T12:00:00Z",
    ).listEvents(WIDE_RANGE);

    expect(event?.sport).toBe("football");
  },
);

test.each([
  ["no list", "<html><body>blocked</body></html>"],
  [
    "another layout in its rows",
    '<li class="list-group-item">A - B 20:00</li>',
  ],
  ["times written in another way", listWith("A - B 20.00h")],
  ["times that do not exist", listWith("A - B (25:00)")],
])("rejects a page with %s", async (_problem, page) => {
  await expect(
    createProvider(page, "2026-12-31T12:00:00Z").listEvents(WIDE_RANGE),
  ).rejects.toThrow(SourceUnavailableError);
});
