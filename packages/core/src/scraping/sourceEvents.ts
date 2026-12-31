import type { TimeRange } from "../domain/SourceProvider.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import type { Stream } from "../domain/Stream.ts";
import { isCertainlySameTeam, isSimilarTeam } from "../names/compareTeams.ts";
import { eventMarks } from "../names/eventMarks.ts";
import { findLeague } from "../names/normalizeLeague.ts";
import { teamDirectory, type TeamName } from "../names/TeamDirectory.ts";
import { foldText } from "../names/words.ts";
import { parseSourceTime } from "../time/parseSourceTime.ts";

const MAX_START_DIFFERENCE_MS = 30 * 60_000;
const TEAM_SIMILARITY_THRESHOLD = 0.8;

/**
 * Builds a stable, trimmed `externalId` from the event title and start instant
 * (never from its position on the page).
 */
export const buildExternalId = (title: string, startsAt: Date): string => {
  const slug = foldText(title)
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const minute = startsAt.toISOString().slice(0, 16) + "Z";
  return `${slug || "event"}-${minute}`;
};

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
    return undefined;
  }
};

export interface ParsedSchedule {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** Appends distinct streams (by URL) for `eventId`. */
export const addUniqueStreams = (
  streamsByEventId: Map<string, Stream[]>,
  eventId: string,
  incoming: readonly Stream[],
): void => {
  if (incoming.length === 0) return;
  const existing = streamsByEventId.get(eventId) ?? [];
  const seen = new Set(existing.map((stream) => stream.url));
  for (const stream of incoming) {
    if (!seen.has(stream.url)) {
      seen.add(stream.url);
      existing.push(stream);
    }
  }
  streamsByEventId.set(eventId, existing);
};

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

/**
 * Removes duplicate events listed by the same source (for example
 * `Zurich - Grasshopper` and `Zurich - Grasshoppers`), keeping the first one
 * and merging distinct streams from dropped duplicates into the kept event.
 * The aggregator intentionally never merges inside a single source.
 */
export const deduplicateSourceEvents = (
  events: readonly SportsEvent[],
): SportsEvent[] => {
  const kept: SportsEvent[] = [];
  for (const event of events) {
    if (!kept.some((existing) => isDuplicateInSource(existing, event))) {
      kept.push(event);
    }
  }
  return kept;
};

/** Deduplicates a parsed schedule while preserving streams from merged duplicates. */
export const deduplicateSchedule = (
  events: readonly SportsEvent[],
  rawStreams: ReadonlyMap<string, readonly Stream[]>,
): ParsedSchedule => {
  const kept: SportsEvent[] = [];
  const streamsByEventId = new Map<string, Stream[]>();
  for (const event of events) {
    const existing = kept.find((candidate) =>
      isDuplicateInSource(candidate, event),
    );
    const targetId = existing ? existing.id : event.id;
    if (!existing) kept.push(event);
    addUniqueStreams(
      streamsByEventId,
      targetId,
      rawStreams.get(event.id) ?? [],
    );
  }
  return { events: kept, streamsByEventId };
};

const isDuplicateInSource = (a: SportsEvent, b: SportsEvent): boolean => {
  if (a.id === b.id) return true;
  if (a.sport !== b.sport) return false;
  if (
    Math.abs(a.startsAt.getTime() - b.startsAt.getTime()) >
    MAX_START_DIFFERENCE_MS
  ) {
    return false;
  }
  if (marksKey(a) !== marksKey(b)) return false;
  const leagueA = findLeague(a, a.sport);
  const leagueB = findLeague(b, b.sport);
  if (leagueA && leagueB && leagueA !== leagueB) return false;
  if (!a.teams || !b.teams) {
    return (
      lettersOf(a.title) !== "" && lettersOf(a.title) === lettersOf(b.title)
    );
  }
  const first: readonly [TeamName, TeamName] = [
    teamDirectory.find(a.teams[0], a.sport),
    teamDirectory.find(a.teams[1], a.sport),
  ];
  const second: readonly [TeamName, TeamName] = [
    teamDirectory.find(b.teams[0], b.sport),
    teamDirectory.find(b.teams[1], b.sport),
  ];
  return isSamePair(first, second) || isSamePair(first, [second[1], second[0]]);
};

const isSamePair = (
  [a1, a2]: readonly [TeamName, TeamName],
  [b1, b2]: readonly [TeamName, TeamName],
): boolean =>
  isCertainlySameTeam(a1, b1)
    ? isSimilarTeam(a2, b2, TEAM_SIMILARITY_THRESHOLD)
    : isCertainlySameTeam(a2, b2) &&
      isSimilarTeam(a1, b1, TEAM_SIMILARITY_THRESHOLD);

const marksKey = (event: SportsEvent): string => {
  const { women, ages } = eventMarks(event);
  return [women ? "women" : "men", ...ages].join(" ");
};

const lettersOf = (text: string): string =>
  foldText(text).replace(/[^\p{L}\p{N}]/gu, "");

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
