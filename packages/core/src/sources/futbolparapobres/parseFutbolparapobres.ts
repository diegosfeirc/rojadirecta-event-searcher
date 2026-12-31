import { load } from "cheerio";
import { AgendaDay } from "../../scraping/AgendaDay.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import {
  inferYear,
  toIsoDay,
  spanishMonth,
} from "../../scraping/sourceDates.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { splitLeague, splitTeams } from "../../scraping/sourceTitles.ts";

export const FUTBOLPARAPOBRES_SOURCE_ID = "futbolparapobres";
/** Verified on 2026-12-31 against NBA/NHL games (`Bucks vs Hawks 17:00` = `20:00Z`). */
const FUTBOLPARAPOBRES_TIME_ZONE = "America/Santiago";

/**
 * Parses the raw HTML of `futbolparapobres.com` (`ul.menu`) without executing
 * client-side JS (which redirects to a betting site).
 */
export const parseFutbolparapobres = (
  response: PageResponse,
  now: Date,
): ParsedSchedule => {
  const $ = load(decodeHtml(response.body));
  const builder = new ScheduleBuilder({
    sourceId: FUTBOLPARAPOBRES_SOURCE_ID,
    baseUrl: response.url,
    timeZone: FUTBOLPARAPOBRES_TIME_ZONE,
  });
  let agendaDay: AgendaDay | undefined;

  $("ul.menu")
    .first()
    .children()
    .each((_, el) => {
      const node = $(el);
      if (el.tagName !== "li") {
        // A header that cannot be read leaves no day, so that its rows never
        // get the day of the block before.
        if (/agenda/i.test(node.text())) {
          agendaDay = readHeader(node.text(), now);
        }
        return;
      }

      const link = node.find("a").first();
      const clock = link.find("span.hora").first().text().trim();
      const label = link.clone();
      label.find("span.hora").remove();
      const { league, title } = splitLeague(label.text());
      const onclick = link.attr("onclick") ?? "";
      const target = /location\.href\s*=\s*['"]([^'"]+)['"]/.exec(onclick)?.[1];

      builder.add({
        title,
        teams: splitTeams(title),
        // Football is the main sport of the site, and the only one it does not name.
        sport: mapSport([node.attr("class"), league], "football"),
        league,
        startsAt: agendaDay?.startOf(clock),
        links: [{ url: target ?? link.attr("href") }],
      });
    });

  return builder.build();
};

/** Reads headers like `31 de Diciembre - Agenda Deportiva`. */
const readHeader = (text: string, now: Date): AgendaDay | undefined => {
  const [, day, monthName = ""] =
    /(\d{1,2})\s+de\s+(\p{L}+)\s*-\s*Agenda/iu.exec(text) ?? [];
  const month = spanishMonth(monthName);
  if (!day || !month) return undefined;
  const year = inferYear(month, Number(day), now);
  return new AgendaDay(
    toIsoDay(year, month, Number(day)),
    FUTBOLPARAPOBRES_TIME_ZONE,
  );
};
