import type { TimeRange } from "../domain/SourceProvider.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import { isCertainlySameTeam, isSimilarTeam } from "../names/compareTeams.ts";
import { eventMarks } from "../names/eventMarks.ts";
import { findLeague } from "../names/normalizeLeague.ts";
import { teamDirectory, type TeamName } from "../names/TeamDirectory.ts";
import { foldText } from "../names/words.ts";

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

/** Splits titles like `"A - B"`, `"A vs B"`, `"A vs. B"` or `"A at B"`. */
export const splitTeams = (title: string): [string, string] | undefined => {
  const parts = title.split(/\s+(?:-|vs\.?|at)\s+/i);
  if (parts.length !== 2) return undefined;
  const home = parts[0]?.trim() ?? "";
  const away = parts[1]?.trim() ?? "";
  return home && away ? [home, away] : undefined;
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

/**
 * Removes duplicate events listed by the same source (for example
 * `Zurich - Grasshopper` and `Zurich - Grasshoppers`), keeping the first one.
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
