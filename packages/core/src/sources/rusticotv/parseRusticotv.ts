import { load } from "cheerio";
import { AgendaDay } from "../../scraping/AgendaDay.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import { resolveHttpUrl } from "../../scraping/resolveHttpUrl.ts";
import { spanishMonth, toIsoDay } from "../../scraping/sourceDates.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { splitLeague, splitTeams } from "../../scraping/sourceTitles.ts";
import { localDay } from "../../time/localDay.ts";

export const RUSTICOTV_SOURCE_ID = "rusticotv";
/** A guess: the site does not say its zone, and its agenda was empty on 2026-12-31. */
const RUSTICOTV_TIME_ZONE = "America/Argentina/Buenos_Aires";

/** Extracts the `agenda.php` iframe URL from the `rusticotv.st` wrapper page. */
export const findAgendaIframeUrl = (
  response: PageResponse,
): string | undefined => {
  const $ = load(decodeHtml(response.body));
  const src = $('iframe[src*="agenda"]').first().attr("src");
  return resolveHttpUrl(src, response.url);
};

/**
 * Parses `rusticotv.st/agenda.php` (`ul.menu`).
 * Returns `undefined` when the page does not contain a `ul.menu` agenda so the
 * provider can report `SourceUnavailableError` instead of an empty day.
 */
export const parseRusticotvAgenda = (
  response: PageResponse,
  now: Date,
): ParsedSchedule | undefined => {
  const $ = load(decodeHtml(response.body));
  const menu = $("ul.menu").first();
  if (menu.length === 0) return undefined;

  const agendaDay = new AgendaDay(
    readDay(menu.text()) ?? localDay(now, RUSTICOTV_TIME_ZONE),
    RUSTICOTV_TIME_ZONE,
  );
  const builder = new ScheduleBuilder({
    sourceId: RUSTICOTV_SOURCE_ID,
    baseUrl: response.url,
    timeZone: RUSTICOTV_TIME_ZONE,
  });

  menu.children("li").each((_, el) => {
    const item = $(el);
    const label = item.children("a").first().text();
    const clock = /\d{1,2}:\d{2}/.exec(label)?.[0] ?? "";
    const { league, title } = splitLeague(label.replace(clock, ""));

    builder.add({
      title,
      teams: splitTeams(title),
      // Football is the main sport of the site, and the only one it does not name.
      sport: mapSport([item.attr("class"), league], "football"),
      league,
      startsAt: agendaDay.startOf(clock),
      links: item
        .find("ul a[href]")
        .toArray()
        .map((link) => ({ url: $(link).attr("href") })),
    });
  });

  // Seen on 2026-12-31: a day without events is a menu with only its date. If
  // it has links but no rows, the rows changed.
  return builder.build({ canBeEmpty: menu.find("a").length === 0 });
};

/** Reads headers like `Agenda - Miercoles 30 de Diciembre de 2026`. */
const readDay = (text: string): string | undefined => {
  const [, day, monthName = "", year] =
    /(\d{1,2})\s+de\s+(\p{L}+)\s+de\s+(\d{4})/iu.exec(text) ?? [];
  const month = spanishMonth(monthName);
  return month ? toIsoDay(Number(year), month, Number(day)) : undefined;
};
