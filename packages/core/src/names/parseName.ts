import { dropMarks } from "./marks.ts";
import { readWords, type Word } from "./words.ts";

/** The name of a team or player, ready to be compared. */
export interface ParsedName {
  /** Without the marks of women and age, and without the kind of club. */
  words: readonly Word[];
  /** `b` or `ii` when the name ends like a reserve team, or empty. Only a dictionary knows that `Willem II` is not one. */
  reserveMark: string;
}

/** Many sources leave these out, and they rarely tell two clubs apart. */
const CLUB_KINDS = new Set(["fc", "cf", "afc", "sc", "ac", "cd"]);

/** A last word on its own, maybe in brackets: the end of `Termalica B-B.` is something else. */
const RESERVE = /\s(?:(b|ii)|\((b|ii)\))$/;

export const parseName = (name: string): ParsedName => {
  // German clubs may start with "1.", and many sources leave it out.
  const text = dropMarks(name).replace(/^1\.\s*(?=\S)/, "");
  const reserve = RESERVE.exec(text);
  const reserveMark = reserve?.[1] ?? reserve?.[2] ?? "";
  const words = readWords(text.slice(0, reserve?.index));
  const withoutKind = words.filter((word) => !CLUB_KINDS.has(word.text));
  return { words: withoutKind.length > 0 ? withoutKind : words, reserveMark };
};
