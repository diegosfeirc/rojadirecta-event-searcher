import { load } from "cheerio";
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

export const STREAM2WATCH_SOURCE_ID = "stream2watch";
const DEFAULT_HTML_TIME_ZONE = "America/Santiago";

const ppvSubstreamSchema = z.object({
  iframe: z.string().optional(),
  locale: z.string().optional(),
});

const ppvFlagSchema = z.union([z.boolean(), z.number()]);

const ppvStreamItemSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string().trim().min(1),
  tag: z.string().optional(),
  starts_at: z.number(),
  always_live: ppvFlagSchema.optional(),
  locale: z.string().optional(),
  category_name: z.string().optional(),
  iframe: z.string().optional(),
  substreams: z.array(ppvSubstreamSchema).optional(),
});

const ppvPayloadSchema = z.object({
  streams: z.array(
    z.object({
      category: z.string(),
      always_live: ppvFlagSchema.optional(),
      streams: z.array(ppvStreamItemSchema),
    }),
  ),
});

export interface ParsedStream2watchPage {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** Extracts the `api.ppv.st` base URL referenced in `stream2watch.sbs` HTML scripts. */
export const findPpvApiUrl = (response: PageResponse): string | undefined => {
  const html = decodeHtml(response.body);
  const match = /(https:\/\/api\.ppv\.[a-z]+)/i.exec(html);
  return match?.[1] ? `${match[1]}/api/streams` : undefined;
};

/**
 * Parses either `api.ppv.st/api/streams` JSON (skips 24/7 channels) or
 * rendered `.match-card` HTML from `stream2watch.sbs`.
 */
export const parseStream2watch = (
  response: PageResponse,
  {
    timeZone = DEFAULT_HTML_TIME_ZONE,
    referenceDate = new Date(),
  }: { timeZone?: string; referenceDate?: Date } = {},
): ParsedStream2watchPage | undefined => {
  const text = decodeHtml(response.body);
  const trimmed = text.trimStart();
  if (
    response.contentType?.includes("application/json") ||
    trimmed.startsWith("{")
  ) {
    return parsePpvJson(text, response.url);
  }
  const $ = load(text);
  if ($(".match-card").length > 0) {
    return parseMatchCards($, response.url, timeZone, referenceDate);
  }
  return undefined;
};

const parsePpvJson = (
  rawJson: string,
  baseUrl: string,
): ParsedStream2watchPage => {
  const payload = ppvPayloadSchema.parse(JSON.parse(rawJson));
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  for (const category of payload.streams) {
    if (category.always_live) continue;
    for (const item of category.streams) {
      if (item.always_live || item.starts_at <= 0) continue;
      const startsAt = new Date(item.starts_at * 1000);
      const title = item.name;
      const teams = splitTeams(title);
      const league = item.tag?.trim();
      const externalId = buildExternalId(title, startsAt);
      const id = createEventId({
        sourceId: STREAM2WATCH_SOURCE_ID,
        externalId,
      });

      rawEvents.push({
        id,
        sport: mapSport(item.category_name, category.category, league),
        title,
        ...(teams ? { teams } : {}),
        ...(league ? { league } : {}),
        startsAt,
        sources: [{ sourceId: STREAM2WATCH_SOURCE_ID, externalId }],
      });

      const streams: Stream[] = [];
      const seen = new Set<string>();
      const addStream = (rawUrl: string | undefined, rawLang?: string) => {
        const url = resolveHttpUrl(rawUrl, baseUrl);
        if (!url || seen.has(url)) return;
        seen.add(url);
        const language = normalizeLanguage(rawLang);
        streams.push({
          url,
          sourceId: STREAM2WATCH_SOURCE_ID,
          type: "iframe",
          ...(language ? { language } : {}),
        });
      };
      addStream(item.iframe, item.locale);
      for (const sub of item.substreams ?? []) {
        addStream(sub.iframe, sub.locale ?? item.locale);
      }
      if (streams.length > 0) streamsByEventId.set(id, streams);
    }
  }

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};

const parseMatchCards = (
  $: ReturnType<typeof load>,
  baseUrl: string,
  timeZone: string,
  referenceDate: Date,
): ParsedStream2watchPage => {
  const rawEvents: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();

  $(".match-card").each((_, el) => {
    const card = $(el);
    const teamNames = card
      .find(".team-name")
      .map((__, t) => $(t).text().trim())
      .get()
      .filter(Boolean);
    const teams: [string, string] | undefined =
      teamNames.length === 2 && teamNames[0] && teamNames[1]
        ? [teamNames[0], teamNames[1]]
        : undefined;
    const altTitle = card
      .find("img.match-poster-img")
      .first()
      .attr("alt")
      ?.trim();
    const title = teams ? `${teams[0]} - ${teams[1]}` : (altTitle ?? "");
    const dateMeta = card.find(".match-date-meta").first().text().trim();
    const href = card.find("a.btn-watch-stream[href]").first().attr("href");
    const startsAt = parseCardStart(href, dateMeta, timeZone, referenceDate);
    if (!title || !startsAt) return;

    const category = card.find(".match-category-tag").first().text().trim();
    const league =
      card.find(".match-poster-overlay .badge").first().text().trim() ||
      undefined;
    const externalId = buildExternalId(title, startsAt);
    const id = createEventId({
      sourceId: STREAM2WATCH_SOURCE_ID,
      externalId,
    });

    rawEvents.push({
      id,
      sport: mapSport(category, league),
      title,
      ...(teams ? { teams } : {}),
      ...(league ? { league } : {}),
      startsAt,
      sources: [{ sourceId: STREAM2WATCH_SOURCE_ID, externalId }],
    });

    const url = resolveHttpUrl(href, baseUrl);
    if (url) {
      streamsByEventId.set(id, [
        { url, sourceId: STREAM2WATCH_SOURCE_ID, type: "iframe" },
      ]);
    }
  });

  return {
    events: deduplicateSourceEvents(rawEvents),
    streamsByEventId,
  };
};

const parseCardStart = (
  href: string | undefined,
  dateMeta: string,
  timeZone: string,
  referenceDate: Date,
): Date | undefined => {
  const timeMatch = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(dateMeta);
  if (!timeMatch) return undefined;
  let hours = Number(timeMatch[1]);
  const minutes = timeMatch[2] ?? "00";
  const period = timeMatch[3]?.toUpperCase();
  if (period === "PM" && hours < 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;

  const decodedHref = href ? decodeURIComponent(href) : "";
  const isoDate = /(\d{4}-\d{2}-\d{2})/.exec(decodedHref)?.[1];
  const day =
    isoDate ??
    `${String(referenceDate.getUTCFullYear())}-${String(referenceDate.getUTCMonth() + 1).padStart(2, "0")}-${String(referenceDate.getUTCDate()).padStart(2, "0")}`;
  try {
    return parseSourceTime(
      `${day}T${String(hours).padStart(2, "0")}:${minutes}`,
      timeZone,
    );
  } catch {
    return undefined;
  }
};
