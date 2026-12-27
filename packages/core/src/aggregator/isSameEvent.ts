import type { SportsEvent } from "../domain/SportsEvent.ts";

/** Decides whether two events are the same match listed twice. */
export type SameEventRule = (a: SportsEvent, b: SportsEvent) => boolean;

/** Sources round or delay the start of the same match by some minutes. */
const MAX_START_DIFFERENCE_MS = 30 * 60_000;

/** What a source writes when a side is not known yet, already normalized. */
const PLACEHOLDERS = new Set(["", "tbd", "tba", "pordefinir"]);

/** What separates both sides in a title: "A - B", "A vs. B", "A @ B". */
const SIDE_SEPARATOR = /\s(?:[-–—@]|vs?\.?)\s/i;

/**
 * The default rule: same sport, start within 30 minutes and same names, with
 * the teams in any order because in some countries the visitor goes first.
 * When either event has no teams, the titles are compared instead.
 *
 * Names must be equal except for case, accents, spaces and punctuation. When in
 * doubt it says no: a wrong merge hides a match, a duplicate can at least be
 * seen. The league is ignored because every source writes it differently.
 */
export const isSameEvent: SameEventRule = (a, b) => {
  // The cheap checks go first: they discard almost every pair.
  if (a.sport !== b.sport) return false;
  const difference = Math.abs(a.startsAt.getTime() - b.startsAt.getTime());
  if (difference > MAX_START_DIFFERENCE_MS) return false;

  if (!a.teams || !b.teams) return isSameTitle(a.title, b.title);
  const [a1, a2] = a.teams;
  const [b1, b2] = b.teams;
  return (
    (isSameName(a1, b1) && isSameName(a2, b2)) ||
    (isSameName(a1, b2) && isSameName(a2, b1))
  );
};

const isSameName = (a: string, b: string) => {
  const name = normalizeName(a);
  return !PLACEHOLDERS.has(name) && name === normalizeName(b);
};

// "TBD vs TBD" is as unknown as a team called "TBD".
const isSameTitle = (a: string, b: string) =>
  isSameName(a, b) &&
  !a
    .split(SIDE_SEPARATOR)
    .some((side) => PLACEHOLDERS.has(normalizeName(side)));

/** Letters and digits of any alphabet, in lower case and without accents. */
const normalizeName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
