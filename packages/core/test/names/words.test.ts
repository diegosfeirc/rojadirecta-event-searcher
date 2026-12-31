import { expect, test } from "vitest";
import { readWords } from "../../src/names/words.ts";

const textsOf = (text: string) => readWords(text).map((word) => word.text);

test.for<[string, string, string[]]>([
  ["case and accents", "Unión ESPAÑOLA", ["union", "espanola"]],
  [
    "letters that are not an accent",
    "Bodø Łódź Đurđevac Gauß Ærø Iğdır",
    ["bodo", "lodz", "durdevac", "gauss", "aero", "igdir"],
  ],
  ["Cyrillic", "Спартак Зенит", ["спартак", "зенит"]],
  [
    "every kind of apostrophe",
    "O'Higgins O’Higgins Women´s",
    ["ohiggins", "ohiggins", "womens"],
  ],
  ["punctuation", "Athletico-PR (Remo)", ["athletico", "pr", "remo"]],
  ["initials", "F.C. Porto", ["fc", "porto"]],
  ["initials stuck to a name", "F.C.Porto", ["fc", "porto"]],
  ["initials without the last dot", "U.N.A.M", ["unam"]],
  ["saints", "Saint St. Sankt", ["st", "st", "st"]],
  ["nothing", " ?! ", []],
])("reads %s", ([, text, expected]) => {
  expect(textsOf(text)).toEqual(expected);
});

test("knows which words are abbreviations", () => {
  const abbreviated = (text: string) =>
    readWords(text)
      .filter((word) => word.abbreviated)
      .map((word) => word.text);

  expect(abbreviated("Atl. Madrid")).toEqual(["atl"]);
  expect(abbreviated("U de Chile")).toEqual(["u"]);
  expect(abbreviated("1. FSV Mainz 5")).toEqual([]);
  expect(abbreviated("F.C. Porto")).toEqual([]);
});
