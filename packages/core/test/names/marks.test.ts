import { expect, test } from "vitest";
import { dropMarks, readMarks } from "../../src/names/marks.ts";

test.for([
  "England Women",
  "FIFA Women's World Cup",
  "Women´s International Friendly",
  "Chile (W)",
  "Spain Liga F femenina",
  "Colo-Colo Femenino",
  "Brasileirão Feminino",
  "Première Ligue Féminine",
  "Liga MX Femenil",
  "FC Barcelona Femení",
  "Arsenal Ladies",
  "Frauen-Bundesliga",
  "Wolfsburg Damen",
])("reads women in %s", (text) => {
  expect(readMarks(text).women).toBe(true);
});

test.for(["Grodzisk W.", "Washington Wizards", "W Connection"])(
  "reads no women in %s",
  (text) => {
    expect(readMarks(text).women).toBe(false);
  },
);

test.for<[string, string[]]>([
  ["FIFA U17 World Cup", ["17"]],
  ["Chile U-20", ["20"]],
  ["Brazil Paulista sub20 Final", ["20"]],
  ["Sudamericano Sub 17", ["17"]],
  ["Under-21 Euro", ["21"]],
  ["Manchester United U9", ["9"]],
  ["Under 9 Cup", ["9"]],
  ["Chile U21s", ["21"]],
  ["Under-18s Cup", ["18"]],
  ["Hannover 96", []],
  ["Schalke 04", []],
])("reads the ages of %s", ([text, ages]) => {
  expect(readMarks(text).ages).toEqual(ages);
});

test("drops every mark and leaves the rest", () => {
  expect(dropMarks("Romania U17 Women")).toBe("romania");
  expect(dropMarks("Chile U21s")).toBe("chile");
  expect(dropMarks("1. FC Köln")).toBe("1. fc koln");
});
