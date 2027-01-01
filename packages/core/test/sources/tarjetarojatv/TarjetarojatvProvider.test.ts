import { expect, test } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { TarjetarojatvProvider } from "../../../src/sources/tarjetarojatv/TarjetarojatvProvider.ts";
import {
  findByTitle,
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const BASE_URL = "https://www.tarjetarojatv.bid/";
const SCHEDULE_URL = "https://www.tarjetarojatv.bid/agendarojatx.json";

/** What matters of the page: the server sends it without events. */
const PAGE = '<!DOCTYPE html><html><script src="app.js"></script></html>';

/** The real file on 2026-12-31, only with fewer matches. */
const schedule = readFixture(import.meta.url, "agendarojatx.json");

const createProvider = (file: string | Uint8Array, urls = [BASE_URL]) =>
  new TarjetarojatvProvider({
    urls,
    fetcher: servePages({ [BASE_URL]: PAGE, [SCHEDULE_URL]: file }),
  });

const buildMatch = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  attributes: {
    match_id: "abc",
    diary_description: "LaLiga:  Barcelona vs Real Madrid",
    home_team: "Barcelona",
    away_team: "Real Madrid",
    watch_time: "2026-12-31 19:00:00",
    embeds: { data: [] },
    ...overrides,
  },
});

const fileWith = (...matches: unknown[]) => JSON.stringify({ data: matches });

test.each([[[BASE_URL]], [[SCHEDULE_URL]]])(
  "reads the schedule file from %j",
  async (urls) => {
    const events = await createProvider(schedule, urls).listEvents(WIDE_RANGE);

    // The starts are the ones of ESPN for the matches of the United States.
    expect(
      events.map(({ id, sport, league, startsAt, title }) =>
        [id, sport, league, startsAt.toISOString(), title].join(" | "),
      ),
    ).toEqual([
      "tarjetarojatv:IkJDKi9b | ice-hockey | NHL Hockey | 2026-12-31T19:00:00.000Z | Columbus Blue Jackets - Washington Capitals",
      "tarjetarojatv:4Oz1RCMi | basketball | USA NBA | 2026-12-31T21:00:00.000Z | Minnesota Timberwolves - Denver Nuggets",
      "tarjetarojatv:0hTd1Xa4 | american-football | USA NFL | 2027-01-01T01:15:00.000Z | Cincinnati Bengals - Baltimore Ravens",
      "tarjetarojatv:4Ygb8XE5 | football | Australia A-League | 2027-01-01T04:00:00.000Z | Auckland FC - Adelaide United",
    ]);
    for (const event of events) {
      expect(sportsEventSchema.safeParse(event).error).toBeUndefined();
    }
  },
);

test("gives the links with their language, resolved against the site", async () => {
  const provider = createProvider(schedule);
  const events = await provider.listEvents(WIDE_RANGE);

  const streams = await provider.getStreams(
    findByTitle(events, "Columbus Blue Jackets - Washington Capitals"),
  );

  expect(streams).toStrictEqual([
    {
      url: "https://www.tarjetarojatv.bid/embed/eventos.html?r=aHR0cHM6Ly9mb290dW5kZXIub25saW5lL3R2dG9kby9uaGwtMS5waHA=",
      sourceId: "tarjetarojatv",
      type: "iframe",
      language: "en",
    },
    {
      url: "https://www.tarjetarojatv.bid/embed/eventos.html?r=aHR0cHM6Ly9mb290dW5kZXIub25saW5lL3R2dG9kby9uaGwtMi5waHA=",
      sourceId: "tarjetarojatv",
      type: "iframe",
      language: "es",
    },
  ]);
  for (const stream of streams) {
    expect(streamSchema.safeParse(stream).error).toBeUndefined();
  }
});

test("takes the title of the description when the event has no teams", async () => {
  const provider = createProvider(
    fileWith(
      buildMatch({
        diary_description: "UFC: Main card",
        home_team: "",
        away_team: "",
      }),
    ),
  );

  expect(await provider.listEvents(WIDE_RANGE)).toMatchObject([
    { title: "Main card", sport: "mma", league: "UFC" },
  ]);
});

test("keeps a match whose optional fields are empty", async () => {
  const embed = { idioma: null, attributes: { embed_iframe: "/embed/1" } };
  const broken = { attributes: { embed_iframe: null } };
  const provider = createProvider(
    fileWith(
      buildMatch({
        home_team: null,
        away_team: null,
        embeds: { data: [null, broken, embed] },
      }),
    ),
  );
  const [event] = await provider.listEvents(WIDE_RANGE);

  expect(event?.title).toBe("Barcelona vs Real Madrid");
  expect(event && (await provider.getStreams(event))).toHaveLength(1);
});

test("uses the other id when a match has no match_id", async () => {
  const events = await createProvider(
    fileWith(buildMatch({ match_id: "" })),
  ).listEvents(WIDE_RANGE);

  expect(events.map(({ id }) => id)).toEqual(["tarjetarojatv:7"]);
});

// The file is like this for some hours, between one day and the next.
test("is empty when the file has no matches", async () => {
  const provider = createProvider(fileWith());

  expect(await provider.listEvents(WIDE_RANGE)).toEqual([]);
});

test("skips an invalid match and keeps the others", async () => {
  const events = await createProvider(
    fileWith(
      buildMatch({ watch_time: null }),
      buildMatch({ watch_time: "soon" }),
      buildMatch(),
    ),
  ).listEvents(WIDE_RANGE);

  expect(events).toHaveLength(1);
});

test.each([
  ["only invalid matches", fileWith({}, null)],
  [
    "links in another field",
    fileWith(
      buildMatch({
        embeds: { data: [{ attributes: { embed_url: "/embed/1" } }] },
      }),
    ),
  ],
  ["another payload", JSON.stringify({ error: "limit" })],
  ["a web page instead of the file", PAGE],
])("rejects with %s", async (_problem, file) => {
  await expect(createProvider(file).listEvents(WIDE_RANGE)).rejects.toThrow(
    SourceUnavailableError,
  );
});
