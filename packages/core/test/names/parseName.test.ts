import { describe, expect, test } from "vitest";
import { parseName } from "../../src/names/parseName.ts";

const textsOf = (name: string) =>
  parseName(name).words.map((word) => word.text);

test.for<[string, string, string[]]>([
  ["the kind of club", "FC Barcelona", ["barcelona"]],
  ["initials of the kind of club", "Esteghlal F.C.", ["esteghlal"]],
  ["a leading 1.", "1. FSV Mainz 05", ["fsv", "mainz", "05"]],
  ["women", "England Women", ["england"]],
  ["women's", "Women’s England", ["england"]],
  ["(W)", "Chile (W)", ["chile"]],
  ["femenino", "Colo-Colo Femenino", ["colo", "colo"]],
  ["U17", "Romania U17", ["romania"]],
  ["U-20 and sub-20", "Chile U-20 Sub-20", ["chile"]],
  ["sub20", "Chile sub20", ["chile"]],
])("drops %s", ([, name, expected]) => {
  expect(textsOf(name)).toEqual(expected);
});

test.for<[string, string, string[]]>([
  ["a name that is only the kind of club", "AC", ["ac"]],
  ["a number that is not the start", "Schalke 04", ["schalke", "04"]],
  ["a number that is a name", "1860 Munich", ["1860", "munich"]],
  ["a W with a dot", "Grodzisk W.", ["grodzisk", "w"]],
])("keeps %s", ([, name, expected]) => {
  expect(textsOf(name)).toEqual(expected);
});

describe("reserve teams", () => {
  test.for<[string, string[]]>([
    ["Espanyol B", ["espanyol"]],
    ["Real Sociedad II", ["real", "sociedad"]],
    ["Celta de Vigo II", ["celta", "de", "vigo"]],
    ["FC Barcelona B", ["barcelona"]],
    ["Espanyol (B)", ["espanyol"]],
    ["Real Sociedad (II)", ["real", "sociedad"]],
    ["Espanyol (B) (W)", ["espanyol"]],
  ])("sets the mark of %s apart", ([name, expected]) => {
    expect(textsOf(name)).toEqual(expected);
    expect(parseName(name).reserveMark).not.toBe("");
  });

  test.for([
    "Termalica B-B.",
    "Termalica B.",
    "Atalanta-B",
    "B",
    "(B)",
    "II",
    "Roma",
  ])("finds none in %s", (name) => {
    expect(parseName(name).reserveMark).toBe("");
  });
});
