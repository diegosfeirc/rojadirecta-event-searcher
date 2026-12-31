import { load, type CheerioAPI } from "cheerio";
import { z } from "zod";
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
import { normalizeLanguage } from "../../scraping/sourceLanguage.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { parseSourceTime } from "../../time/parseSourceTime.ts";

export const ROJADIRECTA_SOURCE_ID = "rojadirecta";
export const ROJADIRECTA_TIME_ZONE = "Europe/Madrid";

const SCHEMA_EVENT_SELECTOR = '[itemtype="http://schema.org/SportsEvent"]';
const TR_EVENT_CARD_SELECTOR = "article.tr-event-card";

const flyembedMatchSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  league: z.string().trim().optional(),
  teamOne: z.string().trim().min(1),
  teamTwo: z.string().trim().min(1),
  date: z.string().trim().optional(),
  time: z.string().trim().optional(),
  ts_et: z.number().optional(),
  iframeUrl: z.string().optional(),
  iframe1: z.string().optional(),
  streams: z
    .array(
      z.object({
        link: z.string().optional(),
        url: z.string().optional(),
        language: z.string().optional(),
      }),
    )
    .optional(),
});

const flyembedPayloadSchema = z.object({
  matches: z.array(flyembedMatchSchema),
});

export interface ParsedSourcePage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

export interface RojadirectaParseOptions {
  /** Time zone for `schema.org/SportsEvent` `startDate` without offset. */
  timeZone?: string;
  /**
   * Time zone for `flyembed` `date`/`time` fields when `ts_et` is absent.
   * Note: lrojadirecta's `js/app.js` appends `Z` (UTC), though live data on
   * 2026-12-31 appeared offset by +5 hours (`Asia/Karachi`).
   */
  flyembedTimeZone?: string;
  /** Reference instant used when `.tr-event-card` only shows `DD/MM`. */
  referenceDate?: Date;
}

/** Extracts the `js/app.js` script URL referenced by an `lrojadirecta.com` HTML shell. */
export const findAppScriptUrl = (
  response: PageResponse,
): string | undefined => {
  const $ = load(decodeHtml(response.body));
  const src = $('script[src*="app.js"]').first().attr("src");
  return resolveHttpUrl(src, response.url);
};

/** Extracts the `PRIMARY_API_URL` endpoint from `lrojadirecta.com`'s `js/app.js`. */
export const findFlyembedApiUrl = (scriptText: string): string | undefined => {
  const match = /PRIMARY_API_URL\s*=\s*['"](https?:\/\/[^'"]+)['"]/.exec(
    scriptText,
  );
  return match?.[1];
};

/**
 * Parses a Rojadirecta response in any of its supported layouts:
 * 1. `flyembed` JSON API (`{ matches: [...] }`) used by `lrojadirecta.com`.
 * 2. `schema.org/SportsEvent` HTML (classic markup with mixed UTF-8/Latin-1).
 * 3. Rendered `.tr-event-card` HTML.
 * Returns `undefined` when the HTML looks like an unhydrated shell.
 */
export const parseRojadirecta = (
  response: PageResponse,
  options: RojadirectaParseOptions = {},
): ParsedSourcePage | undefined => {
  const text = decodeHtml(response.body);
  const trimmed = text.trimStart();
  if (
    response.contentType?.includes("application/json") ||
    trimmed.startsWith("{")
  ) {
    return parseFlyembedJson(
      text,
      response.url,
      options.flyembedTimeZone ?? "UTC",
    );
  }
  const $ = load(text);
  if ($(SCHEMA_EVENT_SELECTOR).length > 0) {
    return parseSchemaOrgEvents(
      $,
      response.url,
      options.timeZone ?? ROJADIRECTA_TIME_ZONE,
    );
  }
  if ($(TR_EVENT_CARD_SELECTOR).length > 0) {
    return parseTrEventCards(
      $,
      response.url,
      options.timeZone ?? ROJADIRECTA_TIME_ZONE,
      options.referenceDate ?? new Date(),
    );
  }
  return undefined;
};

const parseFlyembedJson = (
  rawJson: string,
  baseUrl: string,
  timeZone: string,
): ParsedSourcePage => {
  const payload = flyembedPayloadSchema.parse(JSON.parse(rawJson));
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  for (const match of payload.matches) {
    const startsAt = readFlyembedStart(match, timeZone);
    if (!startsAt) continue;
    const title = `${match.teamOne} - ${match.teamTwo}`;
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: ROJADIRECTA_SOURCE_ID,
      externalId,
    });
    const league = match.league;
    rawEvents.push({
      id,
      sport: mapSport(league),
      title,
      teams: [match.teamOne, match.teamTwo],
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: ROJADIRECTA_SOURCE_ID, externalId }],
    });

    const candidateStreams: Stream[] = [];
    const addStream = (rawUrl: string | undefined, rawLang?: string) => {
      const url = resolveHttpUrl(rawUrl, baseUrl);
      if (!url) return;
      const language = normalizeLanguage(rawLang);
      candidateStreams.push({
        url,
        sourceId: ROJADIRECTA_SOURCE_ID,
        type: "iframe",
        ...(language ? { language } : {}),
      });
    };
    addStream(match.iframeUrl);
    addStream(match.iframe1);
    for (const s of match.streams ?? []) {
      addStream(s.link ?? s.url, s.language);
    }
    mergeStreams(streamsByEventId, id, candidateStreams);
  }

  return finalizeEvents(rawEvents, streamsByEventId);
};

const readFlyembedStart = (
  match: z.infer<typeof flyembedMatchSchema>,
  timeZone: string,
): Date | undefined => {
  if (match.ts_et !== undefined) {
    return new Date(match.ts_et * 1000);
  }
  if (!match.date || !match.time) return undefined;
  const local = `${match.date}T${match.time.slice(0, 5)}`;
  try {
    return parseSourceTime(local, timeZone);
  } catch {
    return undefined;
  }
};

const parseSchemaOrgEvents = (
  $: CheerioAPI,
  baseUrl: string,
  timeZone: string,
): ParsedSourcePage => {
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  $(SCHEMA_EVENT_SELECTOR).each((_, el) => {
    const row = $(el);
    const title = row.find('[itemprop="name"]').first().text().trim();
    const startRaw = row
      .find('meta[itemprop="startDate"]')
      .first()
      .attr("content")
      ?.trim();
    if (!title || !startRaw) return;
    let startsAt: Date;
    try {
      startsAt = parseSourceTime(startRaw, timeZone);
    } catch {
      return;
    }

    const menuTitle = row.find(".menutitle").first();
    const sportEs = menuTitle.find("span.es").first().text().trim();
    const sportEn = menuTitle.find("span.en").first().text().trim();
    const headerText = menuTitle.text();
    const leagueMatch = /\(([^)]+)\)\s*:/.exec(headerText);
    const league = leagueMatch?.[1]?.trim();
    const teams = splitTeams(title);
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: ROJADIRECTA_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(sportEn, sportEs, league),
      title,
      ...(teams ? { teams } : {}),
      // Keep the site's exact league string (e.g. "Spain Primera Division") so
      // the aggregator normalizes it without a conflicting leagueCountry.
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: ROJADIRECTA_SOURCE_ID, externalId }],
    });

    const streams: Stream[] = [];
    row.find("table.taboastreams tr").each((__, tr) => {
      const link = $(tr).find('a[rel="nofollow"][target="_blank"]').first();
      const url = resolveHttpUrl(link.attr("href"), baseUrl);
      if (!url) return;
      const cells = $(tr).find("td");
      // Columns: P2P | Name | Lang | Type | Kbps | Play.
      // Kbps is ignored because the site reports 1000 for every link (SCRUM-18).
      const language = normalizeLanguage(cells.eq(2).text());
      streams.push({
        url,
        sourceId: ROJADIRECTA_SOURCE_ID,
        type: "iframe",
        ...(language ? { language } : {}),
      });
    });
    mergeStreams(streamsByEventId, id, streams);
  });

  return finalizeEvents(rawEvents, streamsByEventId);
};

const parseTrEventCards = (
  $: CheerioAPI,
  baseUrl: string,
  timeZone: string,
  referenceDate: Date,
): ParsedSourcePage => {
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  $(TR_EVENT_CARD_SELECTOR).each((_, el) => {
    const parsed = readTrEventCard($, $(el), baseUrl, timeZone, referenceDate);
    if (!parsed) return;
    rawEvents.push(parsed.event);
    mergeStreams(streamsByEventId, parsed.event.id, parsed.streams);
  });

  return finalizeEvents(rawEvents, streamsByEventId);
};

const readTrEventCard = (
  $: CheerioAPI,
  card: ReturnType<CheerioAPI>,
  baseUrl: string,
  timeZone: string,
  referenceDate: Date,
): { event: SportsEvent; streams: Stream[] } | undefined => {
  const home = card.find(".team-t1").first().text().trim();
  const away = card.find(".team-t2").first().text().trim();
  const title =
    home && away
      ? `${home} - ${away}`
      : card.find(".tr-match-title").first().text().replace(/\s+/g, " ").trim();
  const timeText = card.find(".tr-event-time").first().text().trim();
  const tzLabel = card.find(".tr-event-tz-label").first().text().trim();
  const dateMatch = /(\d{1,2})\/(\d{1,2})/.exec(tzLabel);
  if (!title || !/^\d{1,2}:\d{2}$/.test(timeText) || !dateMatch) {
    return undefined;
  }
  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const year = referenceDate.getUTCFullYear();
  const pad = (n: number) => String(n).padStart(2, "0");
  const local = `${String(year)}-${pad(month)}-${pad(day)}T${timeText.padStart(5, "0")}`;
  let startsAt: Date;
  try {
    startsAt = parseSourceTime(local, timeZone);
  } catch {
    return undefined;
  }
  const badgeTitle = card.find(".tr-competition-badge").first().attr("title");
  const leagueRaw = card
    .find(".tr-league-name")
    .first()
    .text()
    .replace(/\s*\(\d+\s*-\s*\d+\)\s*$/, "")
    .trim();
  const league = leagueRaw || undefined;
  const externalId = buildExternalId(title, startsAt);
  const id = createEventId({
    sourceId: ROJADIRECTA_SOURCE_ID,
    externalId,
  });
  const teams: [string, string] | undefined =
    home && away ? [home, away] : splitTeams(title);

  const streams: Stream[] = [];
  card.find("a.channel-stream-link[href]").each((__, link) => {
    const url = resolveHttpUrl($(link).attr("href"), baseUrl);
    if (!url) return;
    const language = normalizeLanguage(
      $(link).find(".channel-badge-quality").first().text(),
    );
    streams.push({
      url,
      sourceId: ROJADIRECTA_SOURCE_ID,
      type: "iframe",
      ...(language ? { language } : {}),
    });
  });

  return {
    event: {
      id,
      sport: mapSport(badgeTitle, league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: ROJADIRECTA_SOURCE_ID, externalId }],
    },
    streams,
  };
};

const mergeStreams = (
  streamsByEventId: Map<string, Stream[]>,
  eventId: string,
  incoming: readonly Stream[],
) => {
  const existing = streamsByEventId.get(eventId) ?? [];
  const seen = new Set(existing.map((s) => s.url));
  for (const stream of incoming) {
    if (!seen.has(stream.url)) {
      seen.add(stream.url);
      existing.push(stream);
    }
  }
  streamsByEventId.set(eventId, existing);
};

const finalizeEvents = (
  rawEvents: readonly SportsEvent[],
  streamsByEventId: Map<string, Stream[]>,
): ParsedSourcePage => {
  const events = deduplicateSourceEvents(rawEvents);
  return { events, streamsByEventId };
};
