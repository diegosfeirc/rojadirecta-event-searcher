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

export const FUTBOLPARAPOBRES_SOURCE_ID = "futbolparapobres";
/** Verified on 2026-12-31 against NBA/NHL games (`Bucks vs Hawks 17:00` = `20:00Z`). */
export const FUTBOLPARAPOBRES_TIME_ZONE = "America/Santiago";

export interface ParsedFutbolparapobresPage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/**
 * Parses the raw HTML of `futbolparapobres.com` (`ul.menu`) without executing
 * client-side JS (which redirects to a betting site).
 */
export const parseFutbolparapobres = (
  response: PageResponse,
  {
    timeZone = FUTBOLPARAPOBRES_TIME_ZONE,
    referenceDate = new Date(),
  }: { timeZone?: string; referenceDate?: Date } = {},
): ParsedFutbolparapobresPage => {
  const $ = load(decodeHtml(response.body));
  const menu = $("ul.menu").first();
  if (menu.length === 0) {
    return { events: [], streamsByEventId: new Map() };
  }

  let currentDate: string | undefined;
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();
  const pad = (n: number) => String(n).padStart(2, "0");

  menu.children().each((_, el) => {
    const node = $(el);
    const headerMatch =
      /(\d{1,2})\s+de\s+([A-Za-záéíóúÁÉÍÓÚ]+)\s*-\s*Agenda/i.exec(node.text());
    if (headerMatch?.[1] && headerMatch[2]) {
      const day = Number(headerMatch[1]);
      const month = spanishMonth(headerMatch[2]);
      if (month) {
        const year = inferYear(month, day, referenceDate);
        currentDate = `${String(year)}-${pad(month)}-${pad(day)}`;
      }
      return;
    }

    if (el.tagName !== "li" || !currentDate) return;
    const link = node.find("a").first();
    const hora = link.find("span.hora").first().text().trim();
    if (!/^\d{1,2}:\d{2}$/.test(hora)) return;

    const cloned = link.clone();
    cloned.find("span.hora").remove();
    const rawText = cloned.text().replace(/\s+/g, " ").trim();
    const leagueMatch = /^([^:]+):\s*(.+)$/.exec(rawText);
    const league = leagueMatch?.[1]?.trim();
    const title = (leagueMatch?.[2] ?? rawText).trim();
    if (!title) return;

    let startsAt: Date;
    try {
      startsAt = parseSourceTime(
        `${currentDate}T${hora.padStart(5, "0")}`,
        timeZone,
      );
    } catch {
      return;
    }

    const teams = splitTeams(title);
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: FUTBOLPARAPOBRES_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(node.attr("class"), league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: FUTBOLPARAPOBRES_SOURCE_ID, externalId }],
    });

    const onclick = link.attr("onclick") ?? "";
    const targetMatch = /location\.href\s*=\s*['"]([^'"]+)['"]/.exec(onclick);
    const rawTarget = targetMatch?.[1] ?? link.attr("href");
    const url = resolveHttpUrl(rawTarget, response.url);
    if (url) {
      streamsByEventId.set(id, [
        { url, sourceId: FUTBOLPARAPOBRES_SOURCE_ID, type: "iframe" },
      ]);
    }
  });

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};
