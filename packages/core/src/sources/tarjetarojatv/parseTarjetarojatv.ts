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
  splitTeams,
} from "../../scraping/sourceEvents.ts";
import { normalizeLanguage } from "../../scraping/sourceLanguage.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { parseSourceTime } from "../../time/parseSourceTime.ts";

export const TARJETAROJATV_SOURCE_ID = "tarjetarojatv";
/** On 2026-12-31, `tarjetarojatv.bid` rendered times in the browser's local zone (America/Santiago). */
export const TARJETAROJATV_TIME_ZONE = "America/Santiago";

export interface ParsedTarjetarojatvPage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** Parses `tarjetarojatv.bid` server-rendered `article.tr-event-card` HTML. */
export const parseTarjetarojatv = (
  response: PageResponse,
  {
    timeZone = TARJETAROJATV_TIME_ZONE,
    referenceDate = new Date(),
  }: { timeZone?: string; referenceDate?: Date } = {},
): ParsedTarjetarojatvPage => {
  const $ = load(decodeHtml(response.body));
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  $("article.tr-event-card").each((_, el) => {
    const card = $(el);
    const home = card.find(".team-t1").first().text().trim();
    const away = card.find(".team-t2").first().text().trim();
    const title =
      home && away
        ? `${home} - ${away}`
        : card
            .find(".tr-match-title")
            .first()
            .text()
            .replace(/\s+/g, " ")
            .trim();
    const timeText = card.find(".tr-event-time").first().text().trim();
    const tzLabel = card.find(".tr-event-tz-label").first().text().trim();
    const dateMatch = /(\d{1,2})\/(\d{1,2})/.exec(tzLabel);
    if (!title || !/^\d{1,2}:\d{2}$/.test(timeText) || !dateMatch) return;

    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const year = inferYear(month, day, referenceDate);
    const pad = (n: number) => String(n).padStart(2, "0");
    const local = `${String(year)}-${pad(month)}-${pad(day)}T${timeText.padStart(5, "0")}`;

    let startsAt: Date;
    try {
      startsAt = parseSourceTime(local, timeZone);
    } catch {
      return;
    }

    const badgeTitle = card.find(".tr-competition-badge").first().attr("title");
    const leagueRaw = card
      .find(".tr-league-name")
      .first()
      .text()
      .replace(/\s*\(\d+\s*-\s*\d+\)\s*$/, "")
      .trim();
    const league = leagueRaw || undefined;
    const teams: [string, string] | undefined =
      home && away ? [home, away] : splitTeams(title);
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: TARJETAROJATV_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(badgeTitle, league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: TARJETAROJATV_SOURCE_ID, externalId }],
    });

    const streams: Stream[] = [];
    const seen = new Set<string>();
    card.find("a.channel-stream-link[href]").each((__, link) => {
      const url = resolveHttpUrl($(link).attr("href"), response.url);
      if (!url || seen.has(url)) return;
      seen.add(url);
      const language = normalizeLanguage(
        $(link).find(".channel-badge-quality").first().text(),
      );
      streams.push({
        url,
        sourceId: TARJETAROJATV_SOURCE_ID,
        type: "iframe",
        ...(language ? { language } : {}),
      });
    });
    if (streams.length > 0) streamsByEventId.set(id, streams);
  });

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};
