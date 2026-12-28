export interface Word {
  text: string;
  /** One letter, or written with a dot: it may stand for a longer word. */
  abbreviated: boolean;
}

/** Letters that Unicode does not split into a simple letter and an accent. */
const SIMPLE_LETTERS: Readonly<Record<string, string>> = {
  ø: "o",
  ł: "l",
  đ: "d",
  ß: "ss",
  æ: "ae",
  ı: "i",
};

/** Lower case without accents or apostrophes. The other punctuation stays, because some rules read it. */
export const foldText = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[øłđßæı]/g, (letter) => SIMPLE_LETTERS[letter] ?? letter)
    .replace(/['’‘´`]/g, "");

/** `f.c.` or `u.n.a.m`: single letters that together are one word. */
const INITIALS = /(?<!\p{L})(?:\p{L}\.){2,}(?:\p{L}(?!\p{L}))?/gu;

/** The words of a text, in the form in which texts of different sources can be compared. */
export const readWords = (text: string): Word[] => {
  const joined = foldText(text).replace(
    INITIALS,
    (initials) => `${initials.replaceAll(".", "")} `,
  );
  return [...joined.matchAll(/([\p{L}\p{N}]+)(\.?)/gu)].map(
    ([, word = "", dot]) => ({
      text: word === "saint" || word === "sankt" ? "st" : word,
      abbreviated: /^\p{L}+$/u.test(word) && (word.length === 1 || dot === "."),
    }),
  );
};

/** The words as one text, so that `Colo-Colo`, `Colo Colo` and `ColoColo` are equal. */
export const joinWords = (words: readonly Word[]): string =>
  words.map(({ text }) => text).join("");
