import { similarity } from "./similarity.ts";
import type { TeamName } from "./TeamDirectory.ts";
import { joinWords, type Word } from "./words.ts";

/** Words that alone say nothing about a team: `Al H.` could be `Al Hilal` or `Al Hazem`. */
const FILLERS = new Set(["al", "de", "del", "el", "la", "los", "of", "the"]);

/** Whether both names can only mean one team, however the sources write it. */
export const isCertainlySameTeam = (a: TeamName, b: TeamName): boolean =>
  decide(a, b) ?? hasSameWords(a, b);

/**
 * Whether both names could mean one team. It is not enough on its own:
 * `Michigan` is similar to `Michigan State` when no dictionary knows them.
 *
 * @param threshold how alike two spellings must be, from 0 to 1
 */
export const isSimilarTeam = (
  a: TeamName,
  b: TeamName,
  threshold: number,
): boolean =>
  decide(a, b) ??
  (hasSameWords(a, b) ||
    containsOther(a.words, b.words) ||
    similarity(joinWords(a.words), joinWords(b.words)) >= threshold);

/** The answer when it does not depend on the spelling. */
const decide = (a: TeamName, b: TeamName): boolean | undefined => {
  if (a.words.length === 0 || b.words.length === 0) return false;
  if (a.isReserve !== b.isReserve) return false;
  if (a.team && b.team) return a.team === b.team;
  const numbers = numbersOf(a);
  const otherNumbers = numbersOf(b);
  // One source may leave the number out, like "Hannover" for "Hannover 96".
  if (numbers && otherNumbers && numbers !== otherNumbers) return false;
  return undefined;
};

const numbersOf = ({ words }: TeamName) =>
  words
    .map(({ text }) => text)
    .filter((text) => /\p{N}/u.test(text))
    .sort()
    .join(" ");

/** The same letters, or the same words when some are only an initial, like `A. Zverev`. */
const hasSameWords = ({ words: a }: TeamName, { words: b }: TeamName) =>
  joinWords(a) === joinWords(b) ||
  (a.length === b.length && matchesAll(a, b, isInitialOf));

/** Every word of the shorter name is in the longer one, maybe abbreviated. */
const containsOther = (a: readonly Word[], b: readonly Word[]) =>
  a.length <= b.length
    ? matchesAll(a, b, isAbbreviationOf)
    : matchesAll(b, a, isAbbreviationOf);

const isAbbreviationOf = (short: Word, long: Word) =>
  short.abbreviated && long.text.startsWith(short.text);

const isInitialOf = (short: Word, long: Word) =>
  short.text.length === 1 && isAbbreviationOf(short, long);

/**
 * Whether each word has its own partner in `others`: an equal word, or one that
 * either of them shortens. At least one word that is not a filler must be equal,
 * because initials alone fit too many names.
 */
const matchesAll = (
  words: readonly Word[],
  others: readonly Word[],
  isShort: (short: Word, long: Word) => boolean,
) => {
  const free = [...others];
  const take = (matches: (other: Word) => boolean) => {
    const index = free.findIndex(matches);
    if (index >= 0) free.splice(index, 1);
    return index >= 0;
  };
  // Equal words first, so that an initial never takes the partner of a whole word.
  const shortened = words.filter(
    (word) => !take((other) => other.text === word.text),
  );
  const hasEqualWord = words.some(
    (word) =>
      !shortened.includes(word) &&
      word.text.length > 1 &&
      !FILLERS.has(word.text),
  );
  return (
    hasEqualWord &&
    shortened.every((word) =>
      take((other) => isShort(word, other) || isShort(other, word)),
    )
  );
};
