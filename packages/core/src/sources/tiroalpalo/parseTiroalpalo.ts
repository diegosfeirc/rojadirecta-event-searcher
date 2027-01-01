import { load } from "cheerio";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import { readSourceTime } from "../../scraping/sourceDates.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { splitTeams } from "../../scraping/sourceTitles.ts";
import { localDay } from "../../time/localDay.ts";

export const TIROALPALO_SOURCE_ID = "tiroalpalo";
const TIROALPALO_TIME_ZONE = "Europe/Madrid";

const HOUR_MS = 60 * 60_000;
/** A match that started this long ago can still be on. */
const MAX_LIVE_MS = 4 * HOUR_MS;
/** From here on, the next time that the clock shows that hour is closer than the last one. */
const HALF_DAY_MS = 12 * HOUR_MS;

/** Parses `tiroalpaloffic.net/directo` (`li.list-group-item > h3 > a`). */
export const parseTiroalpalo = (
  response: PageResponse,
  now: Date,
): ParsedSchedule => {
  const $ = load(decodeHtml(response.body));
  const builder = new ScheduleBuilder({
    sourceId: TIROALPALO_SOURCE_ID,
    baseUrl: response.url,
    timeZone: TIROALPALO_TIME_ZONE,
  });

  $("li.list-group-item").each((_, el) => {
    const link = $(el).find("h3 a[href]").first();
    const rawTitle = link.text().replace(/\s+/g, " ").trim();
    const href = link.attr("href");
    if (!rawTitle || !href) {
      builder.addUnreadable();
      return;
    }

    // Items without an explicit clock time (like general roundups) cannot be
    // placed reliably in a time range.
    const timeMatch = /\((\d{1,2}:\d{2})\)$/.exec(rawTitle);
    if (!timeMatch?.[1]) {
      // With a time written in another way, the site changed. `31.12.2026` is a date.
      if (/(?<![\d.])\d{1,2}[:.h]\d{2}(?![\d.])/i.test(rawTitle))
        builder.addUnreadable();
      else builder.ignore();
      return;
    }
    const startsAt = readStart(timeMatch[1], now);
    if (startsAt === "unknown day") {
      builder.ignore();
      return;
    }

    const title = rawTitle.slice(0, timeMatch.index);
    const leagueHint = /\/(united-cup|nba|formula-1|motogp|laliga)[^/]*/i.exec(
      href,
    )?.[1];
    const league = leagueHint
      ?.replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    // The last part of the path is the match, and a team can be called `Motor`.
    const sections = href.replace(/\/+$/, "").split("/").slice(0, -1).join(" ");

    builder.add({
      title,
      teams: splitTeams(title),
      sport: mapSport([sections, league]),
      league,
      startsAt,
      links: [{ url: href }],
    });
  });

  return builder.build();
};

/**
 * The page lists the matches of today and tomorrow with their time and no date.
 * One that started some hours ago is either almost over or the one of tomorrow,
 * and a wrong day is worse than no event, so its day stays unknown.
 *
 * @returns `undefined` when `clock` is not a time, like `25:00`
 */
const readStart = (
  clock: string,
  now: Date,
): Date | "unknown day" | undefined => {
  const today = Temporal.PlainDate.from(localDay(now, TIROALPALO_TIME_ZONE));
  const startIn = (days: number) =>
    readSourceTime(
      `${today.add({ days }).toString()}T${clock.padStart(5, "0")}`,
      TIROALPALO_TIME_ZONE,
    );
  const startToday = startIn(0);
  if (!startToday) return undefined;
  const isPast = startToday <= now;
  const last = isPast ? startToday : startIn(-1);
  const next = isPast ? startIn(1) : startToday;

  const age = last ? now.getTime() - last.getTime() : Infinity;
  if (age <= MAX_LIVE_MS) return last;
  return age < HALF_DAY_MS ? "unknown day" : next;
};
