import { expect, test } from "vitest";
import { readJson } from "../../src/scraping/readJson.ts";

const read = (text: string) =>
  readJson({
    url: "https://site.test/",
    body: new TextEncoder().encode(text),
  });

test("reads an object", () => {
  expect(read('\n {"matches": []}')).toEqual({ matches: [] });
});

test("gives nothing for a web page", () => {
  expect(read("<!doctype html><html></html>")).toBeUndefined();
});

test("fails when the JSON is cut", () => {
  expect(() => read('{"matches": [')).toThrow(SyntaxError);
});
