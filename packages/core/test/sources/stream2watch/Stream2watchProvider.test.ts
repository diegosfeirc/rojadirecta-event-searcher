import { expect, test } from "vitest";
import {
  sportsEventSchema,
  type SportsEvent,
} from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { Stream2watchProvider } from "../../../src/sources/stream2watch/Stream2watchProvider.ts";
import {
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const SITE_URL = "https://stream2watch.sbs/";
const API_URL = "https://api.ppv.st/api/streams";

// Real answers of the servers on 2026-12-31, only with fewer items.
const sitePage = readFixture(import.meta.url, "stream2watch.html");
const apiAnswer = readFixture(import.meta.url, "ppv-streams.json");

const createProvider = (answer: string | Uint8Array = apiAnswer) =>
  new Stream2watchProvider({
    urls: [API_URL],
    fetcher: servePages({ [API_URL]: answer }),
  });

/** An item of the API; each test replaces only the fields it is about. */
const buildItem = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: "Liverpool vs. Arsenal",
  tag: "Premier League",
  starts_at: 1798902000,
  always_live: 0,
  locale: "en",
  category_name: "Football",
  iframe: "https://streamer.st/embed/pl/liv-ars",
  substreams: [],
  ...overrides,
});

const answerWith = (...items: unknown[]) =>
  JSON.stringify({
    success: true,
    streams: [{ category: "Any", always_live: false, streams: items }],
  });

const listOne = async (item: Record<string, unknown>) => {
  const [event] = await createProvider(answerWith(buildItem(item))).listEvents(
    WIDE_RANGE,
  );
  return event;
};

const summaryOf = ({
  sources,
  sport,
  league,
  startsAt,
  title,
  teams,
}: SportsEvent) =>
  [
    sources[0].externalId,
    sport,
    league,
    startsAt.toISOString(),
    teams?.join(" / ") ?? `(${title})`,
  ].join(" | ");

test("reads the events of the API and leaves out the channels that are always on", async () => {
  const events = await createProvider().listEvents(WIDE_RANGE);

  expect(events.map(summaryOf)).toEqual([
    "34269 | american-football | NFL | 2027-01-01T01:15:00.000Z | Baltimore Ravens / Cincinnati Bengals",
    "34459 | basketball | NBA | 2026-12-31T23:00:00.000Z | Brooklyn Nets / Sacramento Kings",
    "34473 | other | Darts | 2027-01-01T12:30:00.000Z | (2026/27 World Championships | Day 18 - Afternoon Session)",
    "34326 | football | LaLiga | 2027-01-02T13:00:00.000Z | Rayo Vallecano / Atlético Madrid",
    "34376 | football | Ligue 1 | 2027-01-02T16:00:00.000Z | Brest / Marseille",
    "34511 | ice-hockey | IIHF World Juniors | 2026-12-31T23:00:00.000Z | Czechia / Canada",
    "33049 | other | PPV | 2027-01-01T01:00:00.000Z | (Kill Tony LIVE New Year's Eve 2026)",
    "34388 | other | Wrestling | 2027-01-02T01:00:00.000Z | (WWE Friday Night Smackdown)",
  ]);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).error).toBeUndefined();
  }
});

test("gives every feed of an event, with its language and its quality when it is known", async () => {
  const provider = createProvider();
  const events = await provider.listEvents(WIDE_RANGE);
  const streamsOf = async (externalId: string) => {
    const event = events.find(
      ({ sources }) => sources[0].externalId === externalId,
    );
    const streams = event ? await provider.getStreams(event) : [];
    for (const stream of streams) {
      expect(streamSchema.safeParse(stream).error).toBeUndefined();
    }
    return streams.map(({ url, language, quality }) => [
      url.replace("https://streamer.st/embed/", ""),
      language,
      quality,
    ]);
  };

  expect(await streamsOf("34459")).toEqual([
    ["nba/2026-12-31/bkn-sac", "en", undefined],
    ["nba/2026-12-31/bkn-sac_540p", "en", 540],
    ["nba/2026-12-31/bkn-sac/away", "en", undefined],
    ["nba/2026-12-31/bkn-sac/away_540p", "en", 540],
  ]);
  // The API says `en-ca` for this one.
  expect(await streamsOf("34511")).toEqual([
    ["iihf-world-juniors/2026-12-31/cze-can", "en", undefined],
    ["iihf-world-juniors/2026-12-31/cze-can_540p", "en", 540],
  ]);
});

test("finds the API in the web page", async () => {
  const provider = new Stream2watchProvider({
    urls: [SITE_URL],
    fetcher: servePages({ [SITE_URL]: sitePage, [API_URL]: apiAnswer }),
  });

  expect(await provider.listEvents(WIDE_RANGE)).toHaveLength(8);
});

test.each([
  ["Football", "Premier League", "football"],
  ["Soccer", "MLS", "football"],
  ["American Football", "NFL", "american-football"],
  ["Australian Football", "AFL", "other"],
  ["Motorsports", "NASCAR", "motorsport"],
  ["Motor Sports", "Formula 1", "motorsport"],
  ["Combat Sports", "UFC", "mma"],
  ["Combat Sports", "Boxing", "boxing"],
  ["Combat Sports", "Bare Knuckle", "other"],
  ["Baseball", "MLB", "baseball"],
  ["Wrestling", "WWE", "other"],
  ["A new category", "Football", "other"],
])("the sport of %s with the tag %s is %s", async (category, tag, sport) => {
  expect((await listOne({ category_name: category, tag }))?.sport).toBe(sport);
});

test.each([
  ["Football", "Leeds v. Everton", ["Leeds", "Everton"]],
  ["Football", "Leeds v Everton", ["Leeds", "Everton"]],
  ["Baseball", "Cubs @ Mets", ["Cubs", "Mets"]],
  ["Combat Sports", "UFC 325: Silva vs. Jones", ["Silva", "Jones"]],
  ["Tennis", "Finals at Turin", undefined],
  ["Darts", "Day 18 - Afternoon Session", undefined],
])("the teams of the %s event %j are %j", async (category, name, teams) => {
  expect((await listOne({ category_name: category, name }))?.teams).toEqual(
    teams,
  );
});

test("leaves out a channel that is always on, even if it has a start", async () => {
  const provider = createProvider(answerWith(buildItem({ always_live: 1 })));

  expect(await provider.listEvents(WIDE_RANGE)).toEqual([]);
});

test("keeps an event whose optional fields are empty", async () => {
  const event = await listOne({
    tag: null,
    locale: null,
    always_live: null,
    substreams: null,
  });

  expect(event?.title).toBe("Liverpool vs. Arsenal");
  expect(event?.league).toBeUndefined();
});

test("a feed without a language has the one of its event", async () => {
  const provider = createProvider(
    answerWith(
      buildItem({
        locale: "es",
        substreams: [
          null,
          { iframe: "https://b.test/" },
          { iframe: "https://c.test/", locale: "" },
        ],
      }),
    ),
  );
  const [event] = await provider.listEvents(WIDE_RANGE);

  const streams = event ? await provider.getStreams(event) : [];
  expect(streams.map(({ language }) => language)).toEqual(["es", "es", "es"]);
});

test("leaves out a category that is always on, even if its items do not say it", async () => {
  const provider = createProvider(
    JSON.stringify({
      success: true,
      streams: [
        {
          always_live: true,
          streams: [buildItem({ always_live: undefined })],
        },
      ],
    }),
  );

  expect(await provider.listEvents(WIDE_RANGE)).toEqual([]);
});

test("skips an invalid item and keeps the others", async () => {
  const provider = createProvider(
    answerWith(buildItem({ name: "" }), null, buildItem({ id: 2 })),
  );

  const events = await provider.listEvents(WIDE_RANGE);

  expect(events.map(({ id }) => id)).toEqual(["stream2watch:2"]);
});

test.each([
  ["a failure of the API", JSON.stringify({ success: false, streams: [] })],
  ["an answer without categories", JSON.stringify({ success: true })],
  ["no events at all", JSON.stringify({ success: true, streams: [] })],
  ["only invalid items", answerWith({ id: 1 }, { id: 2 })],
  ["a page without the API", "<html><body>blocked</body></html>"],
])("rejects with %s", async (_problem, answer) => {
  await expect(createProvider(answer).listEvents(WIDE_RANGE)).rejects.toThrow(
    SourceUnavailableError,
  );
});

test("says once which source failed, and which page did", async () => {
  const provider = new Stream2watchProvider({
    urls: [SITE_URL],
    fetcher: servePages({ [SITE_URL]: sitePage, [API_URL]: "<html></html>" }),
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toThrow(
    `Stream2Watch is unavailable at ${SITE_URL}: ${SITE_URL}: ${API_URL} did not answer with JSON`,
  );
});
