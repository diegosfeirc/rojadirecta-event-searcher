import { foldText } from "./words.ts";

/** What tells the teams of one club or country apart, besides the name. */
export interface Marks {
  women: boolean;
  /** The age limits that are written, like `17`. */
  ages: readonly string[];
}

// Both read folded text.
const WOMEN =
  /\(w\)|\b(?:wom[ae]ns?|ladies|femenin[oa]s?|femenil|femeni|feminin[aeo]?s?|femminile|frauen|damen)\b/g;
const AGE = /\b(?:u|sub|under)[\s-]?(\d{1,2})s?\b/g;

export const readMarks = (text: string): Marks => {
  const folded = foldText(text);
  return {
    women: folded.search(WOMEN) >= 0,
    ages: [...folded.matchAll(AGE)].map(([, age = ""]) => age),
  };
};

/** The folded text without its marks, which not every source writes in the name. */
export const dropMarks = (text: string): string =>
  foldText(text).replace(WOMEN, " ").replace(AGE, " ").trim();
