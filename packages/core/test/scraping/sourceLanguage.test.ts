import { expect, test } from "vitest";
import { languageSchema } from "../../src/domain/Stream.ts";
import { normalizeLanguage } from "../../src/scraping/sourceLanguage.ts";

test.each([
  ["cz", "cs"],
  ["du", "nl"],
  ["cr", "hr"],
  [" ES ", "es"],
  ["en", "en"],
  ["en-ca", "en"],
  ["pt_BR", "pt"],
])("normalizes %j to %j", (raw, expected) => {
  const result = normalizeLanguage(raw);
  expect(result).toBe(expected);
  expect(languageSchema.safeParse(result).success).toBe(true);
});

test.each([undefined, "", "  ", "eng", "xx1", "123", "hd", "xx"])(
  "omits invalid language code %j",
  (raw) => {
    expect(normalizeLanguage(raw)).toBeUndefined();
  },
);
