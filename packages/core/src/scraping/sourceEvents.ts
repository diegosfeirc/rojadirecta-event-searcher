import type { TimeRange } from "../domain/SourceProvider.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import type { Stream } from "../domain/Stream.ts";
import { foldText } from "../names/words.ts";
import { parseSourceTime } from "../time/parseSourceTime.ts";

/** Keeps only events starting in `[range.from, range.to)`. */
export const filterEventsInRange = (
  events: readonly SportsEvent[],
  range: TimeRange,
): SportsEvent[] => {
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();
  return events.filter((event) => {
    const startMs = event.startsAt.getTime();
    return startMs >= fromMs && startMs < toMs;
  });
};

/** `"A - B"`, `"A vs B"` or `"A vs. B"`: what most sites write. */
const TEAM_SEPARATOR = /\s+(?:-|vs\.?)\s+/i;

/** Splits a title into its two sides. A site that writes them in another way gives its own separator. */
export const splitTeams = (
  title: string,
  separator = TEAM_SEPARATOR,
): [string, string] | undefined => {
  const parts = title.split(separator);
  if (parts.length !== 2) return undefined;
  const home = parts[0]?.trim() ?? "";
  const away = parts[1]?.trim() ?? "";
  return home && away ? [home, away] : undefined;
};

/** Splits labels like `"NBA: Spurs vs Hornets"`. Without a league, the whole label is the title. */
export const splitLeague = (
  label: string,
): { league?: string; title: string } => {
  const text = label.replace(/\s+/g, " ").trim();
  const [, league, title] = /^([^:]+):\s*(.+)$/.exec(text) ?? [];
  return league && title ? { league, title } : { title: text };
};

/** The instant of a time that a site writes, or `undefined` when it is not one: the builder counts that row as unreadable. */
export const readSourceTime = (
  local: string,
  timeZone: string,
): Date | undefined => {
  try {
    return parseSourceTime(local, timeZone);
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
};

/** Resolves an HTTP(S) URL against a page URL, ignoring non-http(s) schemes. */
export const resolveHttpUrl = (
  href: string | undefined,
  baseUrl: string,
): string | undefined => {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed || trimmed === "#") return undefined;
  try {
    const resolved = new URL(trimmed, baseUrl);
    return resolved.protocol === "http:" || resolved.protocol === "https:"
      ? resolved.toString()
      : undefined;
  } catch {
    return undefined; // Not a URL: the event stays, without this link.
  }
};

export interface ParsedSchedule {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** Returns distinct streams belonging to `sourceId`'s references in `event`. */
export const selectStreamsForEvent = (
  event: SportsEvent,
  sourceId: string,
  streamsByEventId: ReadonlyMap<string, readonly Stream[]>,
): Stream[] => {
  const seen = new Set<string>();
  const streams: Stream[] = [];
  for (const ref of event.sources) {
    if (ref.sourceId !== sourceId) continue;
    for (const stream of streamsByEventId.get(
      `${sourceId}:${ref.externalId}`,
    ) ?? []) {
      if (!seen.has(stream.url)) {
        seen.add(stream.url);
        streams.push(stream);
      }
    }
  }
  return streams;
};

/** Parses a Spanish month name (e.g. `"Diciembre"`) to its 1-based month number. */
export const spanishMonth = (name: string): number | undefined => {
  const months: Readonly<Record<string, number>> = {
    enero: 1,
    febrero: 2,
    marzo: 3,
    abril: 4,
    mayo: 5,
    junio: 6,
    julio: 7,
    agosto: 8,
    septiembre: 9,
    setiembre: 9,
    octubre: 10,
    noviembre: 11,
    diciembre: 12,
  };
  return months[foldText(name)];
};

/** The day as `2026-12-31`. Whoever reads it finds out whether it exists. */
export const toIsoDay = (year: number, month: number, day: number): string =>
  [
    String(year),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");

/**
 * Infers the calendar year for a day/month header without a year (like
 * `"31 de Diciembre"` or `"01 de Enero"`) relative to `reference`.
 */
export const inferYear = (
  month: number,
  day: number,
  reference: Date,
): number => {
  const refYear = reference.getUTCFullYear();
  const candidates = [refYear - 1, refYear, refYear + 1];
  let bestYear = refYear;
  let bestDistance = Infinity;
  for (const year of candidates) {
    const distance = Math.abs(
      Date.UTC(year, month - 1, day) - reference.getTime(),
    );
    if (distance < bestDistance) {
      bestDistance = distance;
      bestYear = year;
    }
  }
  return bestYear;
};
