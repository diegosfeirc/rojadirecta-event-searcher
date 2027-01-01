import { expect, test } from "vitest";
import { sportsEventSchema } from "../../src/domain/SportsEvent.ts";
import { ScraperError } from "../../src/errors.ts";
import {
  ScheduleBuilder,
  type ScheduleRow,
} from "../../src/scraping/ScheduleBuilder.ts";
import { selectStreamsForEvent } from "../../src/scraping/sourceEvents.ts";

const newBuilder = () =>
  new ScheduleBuilder({
    sourceId: "site-a",
    baseUrl: "https://site.test/agenda",
    timeZone: "Europe/Madrid",
  });

/** A valid row; each test replaces only the fields it is about. */
const buildRow = (overrides: Partial<ScheduleRow> = {}): ScheduleRow => ({
  title: "Real Madrid - Barcelona",
  teams: ["Real Madrid", "Barcelona"],
  sport: "football",
  startsAt: new Date("2026-12-12T20:00:00Z"),
  links: [],
  ...overrides,
});

const buildSchedule = (rows: readonly ScheduleRow[]) => {
  const builder = newBuilder();
  for (const row of rows) builder.add(row);
  return builder.build();
};

const idsOf = (rows: readonly ScheduleRow[]) =>
  buildSchedule(rows).events.map(({ sources }) =>
    sources.map(({ externalId }) => externalId),
  );

test("builds a valid event with its links", () => {
  const { events, streamsByEventId } = buildSchedule([
    buildRow({
      title: "  Real Madrid -\n Barcelona ",
      league: " LaLiga ",
      links: [
        { url: "/live?id=1", language: "en-ca", quality: 540 },
        { url: "https://other.test/", language: "hd" },
        { url: "javascript:void(0)" },
        { url: undefined },
      ],
    }),
  ]);

  expect(events).toStrictEqual([
    {
      id: "site-a:real-madrid-barcelona-football-2026-12-12",
      sport: "football",
      title: "Real Madrid - Barcelona",
      teams: ["Real Madrid", "Barcelona"],
      league: "LaLiga",
      startsAt: new Date("2026-12-12T20:00:00Z"),
      sources: [
        {
          sourceId: "site-a",
          externalId: "real-madrid-barcelona-football-2026-12-12",
        },
      ],
    },
  ]);
  expect(sportsEventSchema.safeParse(events[0]).success).toBe(true);
  expect(streamsByEventId.get(events[0]?.id ?? "")).toStrictEqual([
    {
      url: "https://site.test/live?id=1",
      sourceId: "site-a",
      type: "iframe",
      language: "en",
      quality: 540,
    },
    { url: "https://other.test/", sourceId: "site-a", type: "iframe" },
  ]);
});

test("the id does not change when the site corrects the time", () => {
  const corrected = new Date("2026-12-12T20:15:00Z");

  expect(idsOf([buildRow({ startsAt: corrected })])).toEqual(
    idsOf([buildRow()]),
  );
});

test("the day of the id is the one of the site", () => {
  const afterMidnight = new Date("2026-12-12T23:30:00Z");

  expect(idsOf([buildRow({ startsAt: afterMidnight })])).toEqual([
    ["real-madrid-barcelona-football-2026-12-13"],
  ]);
});

test("the same title in two sports is two events", () => {
  const rows = [buildRow(), buildRow({ sport: "basketball" })];

  expect(new Set(idsOf(rows).flat()).size).toBe(2);
});

test("prefers the id of the site", () => {
  expect(idsOf([buildRow({ externalId: "34310" })])).toEqual([["34310"]]);
});

test.each(["", "  "])("builds an id when the one of the site is %j", (id) => {
  expect(idsOf([buildRow({ externalId: id })])).toEqual(idsOf([buildRow()]));
});

test("a repeated row is one event with every distinct link", () => {
  const { events, streamsByEventId } = buildSchedule([
    buildRow({ links: [{ url: "/1" }, { url: "/2" }] }),
    buildRow({ links: [{ url: "/2" }, { url: "/3" }] }),
  ]);

  expect(events).toHaveLength(1);
  expect(events[0]?.sources).toHaveLength(1);
  expect(
    streamsByEventId.get(events[0]?.id ?? "")?.map(({ url }) => url),
  ).toEqual([
    "https://site.test/1",
    "https://site.test/2",
    "https://site.test/3",
  ]);
});

test("an event listed twice is found by either reference, in any order of the rows", () => {
  const rows = [
    buildRow({
      title: "Zurich - Grasshopper",
      teams: ["Zurich", "Grasshopper"],
      links: [{ url: "/1" }],
    }),
    buildRow({
      title: "Zurich - Grasshoppers",
      teams: ["Zurich", "Grasshoppers"],
      links: [{ url: "/2" }],
    }),
  ];
  const { events } = buildSchedule(rows);
  const [event] = events;
  if (!event) throw new Error("There is no event.");

  expect(events).toHaveLength(1);
  expect(event.sources).toHaveLength(2);
  const { streamsByEventId } = buildSchedule([...rows].reverse());
  for (const ref of event.sources) {
    const streams = selectStreamsForEvent(
      { ...event, sources: [ref] },
      "site-a",
      streamsByEventId,
    );
    expect(streams.map(({ url }) => url).sort()).toEqual([
      "https://site.test/1",
      "https://site.test/2",
    ]);
  }
});

test("both games of a double header say their time in the id, whatever their order", () => {
  const first = buildRow({ startsAt: new Date("2026-12-12T15:00:00Z") });
  const second = buildRow({ startsAt: new Date("2026-12-12T20:00:00Z") });
  const id = "real-madrid-barcelona-football-2026-12-12";

  expect(idsOf([first, second])).toEqual([
    [`${id}-2026-12-12T15:00Z`],
    [`${id}-2026-12-12T20:00Z`],
  ]);
  expect(idsOf([second, first]).reverse()).toEqual(idsOf([first, second]));
});

test("the second game of a double header keeps its links when the first one leaves the page", () => {
  const first = buildRow({ startsAt: new Date("2026-12-12T15:00:00Z") });
  const second = buildRow({
    startsAt: new Date("2026-12-12T20:00:00Z"),
    links: [{ url: "/second" }],
  });
  const event = buildSchedule([first, second]).events[1];
  if (!event) throw new Error("There is no second game.");

  const { streamsByEventId } = buildSchedule([second]);

  expect(
    selectStreamsForEvent(event, "site-a", streamsByEventId).map(
      ({ url }) => url,
    ),
  ).toEqual(["https://site.test/second"]);
});

test("an id that two games could have leads to neither", () => {
  const first = buildRow({
    startsAt: new Date("2026-12-12T15:00:00Z"),
    links: [{ url: "/first" }],
  });
  const second = buildRow({ links: [{ url: "/second" }] });
  const event = buildSchedule([first]).events[0];
  if (!event) throw new Error("There is no first game.");

  const { streamsByEventId } = buildSchedule([first, second]);

  expect(selectStreamsForEvent(event, "site-a", streamsByEventId)).toEqual([]);
});

test("men and women at the same time say their league too", () => {
  const { events, streamsByEventId } = buildSchedule([
    buildRow({ league: "LaLiga", links: [{ url: "/men" }] }),
    buildRow({ league: "Liga F femenina", links: [{ url: "/women" }] }),
  ]);

  expect(events.map(({ id }) => id)).toEqual([
    "site-a:real-madrid-barcelona-football-2026-12-12-2026-12-12T20:00Z-laliga",
    "site-a:real-madrid-barcelona-football-2026-12-12-2026-12-12T20:00Z-liga-f-femenina",
  ]);
  expect(
    [...streamsByEventId.values()].map((streams) =>
      streams.map(({ url }) => url),
    ),
  ).toEqual([["https://site.test/men"], ["https://site.test/women"]]);
});

test("undecided matches with their own ids stay apart", () => {
  const undecided = buildRow({ title: "TBD - TBD", teams: ["TBD", "TBD"] });

  expect(
    idsOf([
      { ...undecided, externalId: "1" },
      { ...undecided, externalId: "2" },
    ]),
  ).toEqual([["1"], ["2"]]);
});

test("rows that nothing tells apart are one event, because they share their id", () => {
  const undecided = buildRow({ title: "TBD - TBD", teams: ["TBD", "TBD"] });

  expect(idsOf([undecided, undecided])).toEqual([
    ["tbd-tbd-football-2026-12-12"],
  ]);
});

test("a race has no teams, even if its title has two parts", () => {
  const { events } = buildSchedule([
    buildRow({
      title: "GP Qatar - Practice 2",
      teams: ["GP Qatar", "Practice 2"],
      sport: "motorsport",
    }),
  ]);

  expect(events[0]?.teams).toBeUndefined();
});

test.each<[string, Partial<ScheduleRow>]>([
  ["no title", { title: " " }],
  ["no start", { startsAt: undefined }],
  ["an impossible start", { startsAt: new Date(NaN) }],
])("drops a row with %s and keeps the others", (_problem, overrides) => {
  expect(buildSchedule([buildRow(overrides), buildRow()]).events).toHaveLength(
    1,
  );
});

test("fails when no row could be read, even if others were ignored", () => {
  const builder = newBuilder();
  builder.ignore();
  builder.add(buildRow({ startsAt: undefined }));
  builder.addUnreadable();

  expect(() => builder.build()).toThrow(ScraperError);
  expect(() => builder.build()).toThrow("none of its 2 events");
});

test("is empty when every row was ignored on purpose", () => {
  const builder = newBuilder();
  builder.ignore();

  expect(builder.build().events).toEqual([]);
});

test("fails without rows, unless the site is known to look like that", () => {
  expect(() => newBuilder().build()).toThrow(ScraperError);
  expect(newBuilder().build({ canBeEmpty: true }).events).toEqual([]);
});
