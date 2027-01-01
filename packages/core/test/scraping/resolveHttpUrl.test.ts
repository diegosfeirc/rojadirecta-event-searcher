import { expect, test } from "vitest";
import { resolveHttpUrl } from "../../src/scraping/resolveHttpUrl.ts";

test.each([
  ["/live", "https://site.test/live"],
  ["https://other.test/a", "https://other.test/a"],
  ["#", undefined],
  ["", undefined],
  [undefined, undefined],
  ["javascript:void(0)", undefined],
  ["https://", undefined],
])("resolves the link %j to %j", (href, expected) => {
  expect(resolveHttpUrl(href, "https://site.test/agenda")).toBe(expected);
});
