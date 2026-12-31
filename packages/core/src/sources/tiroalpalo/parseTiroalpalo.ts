import { load } from "cheerio";
import { createEventId, type SportsEvent } from "../../domain/SportsEvent.ts";
import type { Stream } from "../../domain/Stream.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  buildExternalId,
  deduplicateSourceEvents,
  resolveHttpUrl,
  splitTeams,
} from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { parseSourceTime } from "../../time/parseSourceTime.ts";

export const TIROALPALO_SOURCE_ID = "tiroalpalo";
export const TIROALPALO_TIME_ZONE = "Europe/Madrid";

export interface ParsedTiroalpaloPage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** Parses `tiroalpaloffic.net/directo` (`li.list-group-item > h3 > a`). */
export const parseTiroalpalo = (
  response: PageResponse,
  {
    timeZone = TIROALPALO_TIME_ZONE,
    referenceDate = new Date(),
  }: { timeZone?: string; referenceDate?: Date } = {},
): ParsedTiroalpaloPage => {
  const $ = load(decodeHtml(response.body));
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePrefix = `${String(referenceDate.getUTCFullYear())}-${pad(referenceDate.getUTCMonth() + 1)}-${pad(referenceDate.getUTCDate())}`;

  $("li.list-group-item").each((_, el) => {
    const link = $(el).find("h3 a[href]").first();
    const rawTitle = link.text().replace(/\s+/g, " ").trim();
    const href = link.attr("href");
    if (!rawTitle || !href) return;

    const timeMatch = /\((\d{1,2}:\d{2})\)\s*$/.exec(rawTitle);
    // Items without an explicit clock time (like general roundups) cannot be
    // placed reliably in a time range.
    if (!timeMatch?.[1]) return;

    const title = rawTitle.slice(0, timeMatch.index).trim();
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
    const leagueHint = /\/(united-cup|nba|formula-1|motogp|laliga)[^/]*/i.exec(
      href,
    )?.[1];
    const league = leagueHint
      ? leagueHint.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      : undefined;
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: TIROALPALO_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(href, league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: TIROALPALO_SOURCE_ID, externalId }],
    });

    const url = resolveHttpUrl(href, response.url);
    if (url) {
      streamsByEventId.set(id, [
        { url, sourceId: TIROALPALO_SOURCE_ID, type: "iframe" },
      ]);
    }
  });

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};
