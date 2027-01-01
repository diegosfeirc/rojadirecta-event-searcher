import { expect, test } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { streamSchema } from "../../../src/domain/Stream.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { normalizeLeague } from "../../../src/names/normalizeLeague.ts";
import { RojadirectaProvider } from "../../../src/sources/rojadirecta/RojadirectaProvider.ts";
import {
  findByTitle,
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const SHELL_URL = "https://lrojadirecta.com/";
const APP_JS_URL = "https://lrojadirecta.com/js/app.js";
const API_URL = "https://flyembed-panel.pages.dev/flyembed/matches";

/** The real answer of the feed on 2026-12-31, only with fewer matches. */
const feed = readFixture(import.meta.url, "flyembed-matches.json");

const createFeedProvider = (answer: string | Uint8Array) =>
  new RojadirectaProvider({
    urls: [API_URL],
    fetcher: servePages({ [API_URL]: answer }),
  });

const buildMatch = (overrides: Record<string, unknown> = {}) => ({
  id: "1",
  league: "NBA",
  teamOne: "Phoenix Suns",
  teamTwo: "New York Knicks",
  date: "2027-01-01",
  time: "07:00",
  iframeUrl: "https://flyembed.sbs/embed/14.php",
  ...overrides,
});

const feedWith = (...matches: unknown[]) => JSON.stringify({ matches });

test("parses lrojadirecta shell -> app.js -> flyembed JSON fixture", async () => {
  const provider = new RojadirectaProvider({
    urls: [SHELL_URL],
    fetcher: servePages({
      [SHELL_URL]: readFixture(import.meta.url, "lrojadirecta-shell.html"),
      [APP_JS_URL]: `const PRIMARY_API_URL = '${API_URL}';`,
      [API_URL]: feed,
    }),
  });
  const events = await provider.listEvents(WIDE_RANGE);

  // The starts are the ones of ESPN for these matches.
  expect(
    events.map(({ id, sport, league, startsAt, teams }) =>
      [id, sport, league, startsAt.toISOString(), teams?.join(" / ")].join(
        " | ",
      ),
    ),
  ).toEqual([
    "rojadirecta:401874431 | american-football | NCAAF | 2027-01-01T00:30:00.000Z | Missouri Tigers / Baylor Bears",
    "rojadirecta:401873156 | american-football | NFL | 2027-01-01T01:15:00.000Z | Cincinnati Bengals / Baltimore Ravens",
    "rojadirecta:401891812 | ice-hockey | NHL | 2026-12-31T23:00:00.000Z | Utah Mammoth / Colorado Avalanche",
    "rojadirecta:401910230 | basketball | NBA | 2026-12-31T21:00:00.000Z | Minnesota Timberwolves / Denver Nuggets",
    "rojadirecta:401910226 | basketball | NBA | 2026-12-31T18:00:00.000Z | Charlotte Hornets / San Antonio Spurs",
  ]);
  const [event] = events;
  expect(event && (await provider.getStreams(event))).toStrictEqual([
    {
      url: "https://flyembed.sbs/embed/1.php",
      sourceId: "rojadirecta",
      type: "iframe",
    },
  ]);
});

test.each(["Premier League", "LaLiga", "Championship"])(
  "a match of %s is football",
  async (league) => {
    const [event] = await createFeedProvider(
      feedWith(buildMatch({ league })),
    ).listEvents(WIDE_RANGE);

    expect(event?.sport).toBe("football");
  },
);

test("gives every link of a match, even if the feed leaves some fields empty", async () => {
  const provider = createFeedProvider(
    feedWith(
      buildMatch({
        league: null,
        iframeUrl: "https://a.test/",
        iframe1: "https://b.test/",
        streams: [
          null,
          { link: null, url: "https://c.test/", language: null },
          { link: " ", url: "https://f.test/", language: "" },
          { link: "https://d.test/", url: "https://e.test/", language: "es" },
        ],
      }),
    ),
  );
  const [event] = await provider.listEvents(WIDE_RANGE);

  const streams = event ? await provider.getStreams(event) : [];
  expect(streams.map(({ url, language }) => [url, language])).toEqual([
    ["https://a.test/", undefined],
    ["https://b.test/", undefined],
    ["https://c.test/", undefined],
    ["https://f.test/", undefined],
    ["https://d.test/", "es"],
  ]);
});

test("skips an invalid match of the feed and keeps the others", async () => {
  const events = await createFeedProvider(
    feedWith(buildMatch({ teamTwo: "" }), buildMatch({ id: "2" })),
  ).listEvents(WIDE_RANGE);

  expect(events.map(({ id }) => id)).toEqual(["rojadirecta:2"]);
});

test.each([
  ["a feed without matches", feedWith()],
  ["another payload", JSON.stringify({ error: "limit" })],
  ["only matches without a start", feedWith(buildMatch({ time: "soon" }))],
  ["a page without the script", "<html><body>blocked</body></html>"],
])("rejects with %s", async (_problem, answer) => {
  await expect(
    createFeedProvider(answer).listEvents(WIDE_RANGE),
  ).rejects.toThrow(SourceUnavailableError);
});

test("parses schema.org SportsEvent HTML with mixed encoding, dedupe, Madrid time and languages", async () => {
  const provider = new RojadirectaProvider({
    urls: ["https://mirror.example/"],
    fetcher: servePages({
      "https://mirror.example/": readFixture(
        import.meta.url,
        "schema-sports-event-mixed.html",
      ),
    }),
  });
  const events = await provider.listEvents(WIDE_RANGE);

  // Zurich - Grasshopper & Zurich - Grasshoppers collapse into one event.
  expect(events).toHaveLength(3);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).success).toBe(true);
  }

  const getafe = findByTitle(events, "Getafe - Atl. Madrid");
  expect(getafe.sport).toBe("football");
  // 2026-12-12T15:00 in Europe/Madrid (CET = UTC+1) -> 14:00Z
  expect(getafe.startsAt.toISOString()).toBe("2026-12-12T14:00:00.000Z");
  expect(getafe.league).toBe("Spain Primera Division");
  expect(getafe.leagueCountry).toBeUndefined();
  expect(
    normalizeLeague({ league: getafe.league ?? "" }, getafe.sport),
  ).toEqual({
    league: "LaLiga",
    leagueCountry: "ES",
  });

  // Raw Latin-1 byte 0xf1 decoded properly as "ñ".
  const tennis = events.find((e) => e.sport === "tennis");
  expect(tennis?.title).toBe("España - Chequia");

  // Streams map cz/du/cr to ISO 639-1, drop invalid "xx1", and leave quality empty.
  const streams = await provider.getStreams(getafe);
  expect(streams).toHaveLength(5);
  for (const stream of streams) {
    expect(streamSchema.safeParse(stream).success).toBe(true);
    expect(stream.quality).toBeUndefined();
  }
  expect(streams.map((s) => s.language)).toEqual([
    "es",
    "cs",
    "nl",
    "hr",
    undefined,
  ]);

  // Merging Zurich - Grasshopper / Grasshoppers preserves streams from both rows.
  const zurich = findByTitle(events, "Zurich - Grasshopper");
  const zurichStreams = await provider.getStreams(zurich);
  expect(zurichStreams.map((s) => s.url)).toEqual([
    "https://stream.example/zurich-1",
    "https://stream.example/zurich-2",
  ]);
});
