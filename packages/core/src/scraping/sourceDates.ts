import { foldText } from "../names/words.ts";
import { parseSourceTime } from "../time/parseSourceTime.ts";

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

const SPANISH_MONTHS: ReadonlyMap<string, number> = new Map([
  ["enero", 1],
  ["febrero", 2],
  ["marzo", 3],
  ["abril", 4],
  ["mayo", 5],
  ["junio", 6],
  ["julio", 7],
  ["agosto", 8],
  ["septiembre", 9],
  ["setiembre", 9],
  ["octubre", 10],
  ["noviembre", 11],
  ["diciembre", 12],
]);

/** Parses a Spanish month name (e.g. `"Diciembre"`) to its 1-based month number. */
export const spanishMonth = (name: string): number | undefined =>
  SPANISH_MONTHS.get(foldText(name));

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
