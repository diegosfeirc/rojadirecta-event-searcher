import { expect, test } from "vitest";
import { sportsEventSchema } from "../../../src/domain/SportsEvent.ts";
import { SourceUnavailableError } from "../../../src/errors.ts";
import { RusticotvProvider } from "../../../src/sources/rusticotv/RusticotvProvider.ts";
import {
  findByTitle,
  readFixture,
  servePages,
  WIDE_RANGE,
} from "../../support/fixturePages.ts";

const SITE_URL = "https://rusticotv.st/";
const AGENDA_URL = "https://rusticotv.st/agenda.php";

const createProvider = (agenda: string | Uint8Array) =>
  new RusticotvProvider({
    urls: [SITE_URL],
    fetcher: servePages({
      [SITE_URL]: readFixture(import.meta.url, "rusticotv.html"),
      [AGENDA_URL]: agenda,
    }),
    // Still December 31 in Buenos Aires.
    now: () => new Date("2027-01-01T01:00:00Z"),
  });

/**
 * Synthetic: the real agenda had no events when it was captured, on 2026-12-31.
 * It has the classes of its style sheet and the nesting that its script expects
 * (`.menu > li > a` and `.menu > li > ul`).
 */
const agendaWith = (header: string, ...rows: string[]) =>
  `<ul class="menu"><center><b>${header}</b></center>${rows.join("")}</ul>`;

const row = (kind: string, label: string, ...links: string[]) =>
  `<li class="${kind}"><a href="#">${label}</a><ul>${links
    .map((link) => `<li><a href="${link}">Canal</a></li>`)
    .join("")}</ul></li>`;

test("reads the events of the agenda, also after midnight", async () => {
  const provider = createProvider(
    agendaWith(
      "Agenda - Miercoles 30 de Diciembre de 2026",
      row(
        "ENG",
        "<span>16:30</span> Premier League: Hull vs Leeds",
        "/1",
        "/2",
      ),
      row(
        "ENG",
        "<span>16:30</span> Premier League: Hull vs Leeds",
        "/2",
        "/3",
      ),
      row("NBA", "<span>23:30</span> NBA: Spurs vs Grizzlies"),
      row("BOX", "<span>00:30</span> Silva vs Jones"),
    ),
  );

  const events = await provider.listEvents(WIDE_RANGE);

  // Buenos Aires is 3 hours behind UTC.
  expect(
    events.map(({ sport, league, startsAt, title }) =>
      [startsAt.toISOString().slice(0, 16), sport, league, title].join(" | "),
    ),
  ).toEqual([
    "2026-12-30T19:30 | football | Premier League | Hull vs Leeds",
    "2026-12-31T02:30 | basketball | NBA | Spurs vs Grizzlies",
    "2026-12-31T03:30 | boxing |  | Silva vs Jones",
  ]);
  for (const event of events) {
    expect(sportsEventSchema.safeParse(event).error).toBeUndefined();
  }
  const streams = await provider.getStreams(
    findByTitle(events, "Hull vs Leeds"),
  );
  expect(streams.map(({ url }) => url)).toEqual([
    "https://rusticotv.st/1",
    "https://rusticotv.st/2",
    "https://rusticotv.st/3",
  ]);
});

test("without a date in the page, uses the day of its own time zone", async () => {
  const events = await createProvider(
    agendaWith("Agenda", row("ENG", "21:00 Premier League: Hull vs Leeds")),
  ).listEvents(WIDE_RANGE);

  expect(events[0]?.startsAt.toISOString()).toBe("2027-01-01T00:00:00.000Z");
});

test("follows the agenda iframe and returns [] when the menu genuinely has no events", async () => {
  const agenda = readFixture(import.meta.url, "agenda-empty.html");

  await expect(createProvider(agenda).listEvents(WIDE_RANGE)).resolves.toEqual(
    [],
  );
});

test.each([
  ["no menu", "<html><body>blocked</body></html>"],
  [
    "links but no rows",
    agendaWith("Agenda", '<div><a href="/1">16:30 Hull vs Leeds</a></div>'),
  ],
  [
    "rows of another layout",
    agendaWith("Agenda", '<li><div class="ev">Hull vs Leeds 16:30</div></li>'),
  ],
])("rejects an agenda with %s", async (_problem, agenda) => {
  await expect(createProvider(agenda).listEvents(WIDE_RANGE)).rejects.toThrow(
    SourceUnavailableError,
  );
});

test("rejects with SourceUnavailableError when neither agenda menu nor iframe exists", async () => {
  const provider = new RusticotvProvider({
    urls: [SITE_URL],
    fetcher: servePages({ [SITE_URL]: "<html><body>blocked</body></html>" }),
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
});
