import { load } from "cheerio";
import { createEventId, type SportsEvent } from "../../domain/SportsEvent.ts";
import type { Stream } from "../../domain/Stream.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  buildExternalId,
  deduplicateSourceEvents,
  inferYear,
  resolveHttpUrl,
  spanishMonth,
  splitTeams,
} from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { parseSourceTime } from "../../time/parseSourceTime.ts";

export const RUSTICOTV_SOURCE_ID = "rusticotv";
export const RUSTICOTV_TIME_ZONE = "America/Argentina/Buenos_Aires";

export interface ParsedRusticotvPage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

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
  {
    timeZone = RUSTICOTV_TIME_ZONE,
    referenceDate = new Date(),
  }: { timeZone?: string; referenceDate?: Date } = {},
): ParsedRusticotvPage | undefined => {
  const $ = load(decodeHtml(response.body));
  const menu = $("ul.menu").first();
  if (menu.length === 0) return undefined;

  const headerText = menu.text();
  const dateMatch =
    /(\d{1,2})\s+de\s+([A-Za-záéíóúÁÉÍÓÚ]+)\s+de\s+(\d{4})/i.exec(headerText);
  const month = dateMatch?.[2] ? spanishMonth(dateMatch[2]) : undefined;
  const day = dateMatch?.[1]
    ? Number(dateMatch[1])
    : referenceDate.getUTCDate();
  const year = dateMatch?.[3]
    ? Number(dateMatch[3])
    : month
      ? inferYear(month, day, referenceDate)
      : referenceDate.getUTCFullYear();
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePrefix = `${String(year)}-${pad(month ?? referenceDate.getUTCMonth() + 1)}-${pad(day)}`;

  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  menu.children("li").each((_, el) => {
    const item = $(el);
    const label = item.children("a").first().text().replace(/\s+/g, " ").trim();
    if (!label) return;
    const timeMatch = /(\d{1,2}:\d{2})/.exec(label);
    if (!timeMatch?.[1]) return;
    const withoutTime = label.replace(timeMatch[1], "").trim();
    const leagueMatch = /^([^:]+):\s*(.+)$/.exec(withoutTime);
    const league = leagueMatch?.[1]?.trim();
    const title = (leagueMatch?.[2] ?? withoutTime).trim();
    if (!title) return;

    let startsAt: Date;
    try {
      startsAt = parseSourceTime(
        `${datePrefix}T${timeMatch[1].padStart(5, "0")}`,
        timeZone,
      );
    } catch {
      return;
    }

    const teams = splitTeams(title);
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: RUSTICOTV_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(item.attr("class"), league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: RUSTICOTV_SOURCE_ID, externalId }],
    });

    const streams: Stream[] = [];
    const seen = new Set<string>();
    item.find("ul a[href]").each((__, link) => {
      const url = resolveHttpUrl($(link).attr("href"), response.url);
      if (!url || seen.has(url)) return;
      seen.add(url);
      streams.push({
        url,
        sourceId: RUSTICOTV_SOURCE_ID,
        type: "iframe",
      });
    });
    if (streams.length > 0) streamsByEventId.set(id, streams);
  });

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};
