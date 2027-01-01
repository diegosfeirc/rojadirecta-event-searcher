import { expect, test } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { FutbolparapobresProvider } from "../../../src/sources/futbolparapobres/FutbolparapobresProvider.ts";
import {
  findByTitle,
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const BASE_URL =
  "https://www.futbolparapobres.com/2026/10/agenda-deportiva_01115862884.html";

/** The real agenda on 2026-12-31, only with fewer rows. */
const fixture = readFixture(import.meta.url, "agenda.html");

const createProvider = (page: string | Uint8Array) =>
  new FutbolparapobresProvider({
    urls: [BASE_URL],
    fetcher: servePages({ [BASE_URL]: page }),
    now: () => new Date("2026-12-31T23:27:44Z"),
  });

const row = (label: string, clock: string) =>
  `<li class="X"><a href="#">${label}<span class="hora">${clock}</span></a></li>`;

test("parses the agenda across midnight and New Year", async () => {
  const events = await createProvider(fixture).listEvents(WIDE_RANGE);

  // The starts are the ones of ESPN for the NBA, the NHL and the NFL.
  expect(
    events.map(({ sport, league, startsAt, title }) =>
      [startsAt.toISOString().slice(0, 16), sport, league, title].join(" | "),
    ),
  ).toEqual([
    "2026-12-29T18:00 | football | Championship | Wrexham vs Blackburn",
    "2026-12-29T19:30 | football | Premier League | Hull vs Leeds",
    "2026-12-29T20:45 | football | Liga Portugal | Benfica vs Sporting",
    "2026-12-30T02:40 | ice-hockey | NHL | Flyers vs Kraken",
    "2026-12-30T03:00 | ice-hockey | NHL | Maple Leafs vs Ducks",
    "2026-12-30T03:30 | basketball | NBA | Rockets vs Lakers",
    "2026-12-31T02:30 | ice-hockey | NHL | Kraken vs Canucks",
    "2026-12-31T03:00 | ice-hockey | NHL | Maple Leafs vs Kings",
    "2026-12-31T18:00 | basketball | NBA | Spurs vs Hornets",
    "2027-01-01T01:15 | american-football | NFL | Ravens vs Bengals",
    "2027-01-01T12:30 | football | Championship | Millwall vs Wolves",
    "2027-01-01T14:00 | football | Saudi Pro League | Neom vs Al-Ahli",
    "2027-01-01T19:00 | ice-hockey | NHL | Panthers vs Predators",
    "2027-01-02T02:30 | basketball | NBA | Celtics vs Jazz",
  ]);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).error).toBeUndefined();
    expect(event.teams).toHaveLength(2);
  }
});

test("takes the link from the script of the row, without running it", async () => {
  const provider = createProvider(fixture);
  const events = await provider.listEvents(WIDE_RANGE);
  const streamsOf = (title: string) =>
    provider.getStreams(findByTitle(events, title));

  expect(await streamsOf("Spurs vs Hornets")).toStrictEqual([
    {
      url: "https://fppdirectostv.blogspot.com/2026/12/spurs-vs-hornets.html",
      sourceId: "futbolparapobres",
      type: "iframe",
    },
  ]);
  // The site publishes the link of these on the day of the match.
  expect(await streamsOf("Millwall vs Wolves")).toEqual([]);
  expect(await streamsOf("Panthers vs Predators")).toEqual([]);
});

test("reads the sport from the class of a row without a league", async () => {
  const [event] = await createProvider(
    `<ul class="menu"><b>31 de Diciembre - Agenda Deportiva</b>
      <li class="NBA"><a href="/a">Spurs vs Hornets <span class="hora">15:00</span></a></li></ul>`,
  ).listEvents(WIDE_RANGE);

  expect(event?.sport).toBe("basketball");
});

test("never gives a row the day of the block before when its header changes", async () => {
  const events = await createProvider(
    `<ul class="menu">
      <center>31 de Diciembre - Agenda Deportiva</center>${row("NBA: A vs B", "15:00")}
      <center>Agenda Deportiva 01/01</center>${row("NBA: C vs D", "15:00")}
    </ul>`,
  ).listEvents(WIDE_RANGE);

  expect(events.map(({ title }) => title)).toEqual(["A vs B"]);
});

test.each([
  ["no agenda", "<html><body>blocked</body></html>"],
  ["an agenda without rows", '<ul class="menu"></ul>'],
  [
    "rows without a header",
    `<ul class="menu">${row("NBA: A vs B", "15:00")}</ul>`,
  ],
  [
    "rows without a time",
    `<ul class="menu"><center>31 de Diciembre - Agenda</center>${row("NBA: A vs B", "")}</ul>`,
  ],
])("rejects a page with %s", async (_problem, page) => {
  await expect(createProvider(page).listEvents(WIDE_RANGE)).rejects.toThrow(
    SourceUnavailableError,
  );
});
