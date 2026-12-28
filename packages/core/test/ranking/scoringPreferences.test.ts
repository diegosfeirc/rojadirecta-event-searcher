import { expect, test } from "vitest";
import { scoringPreferencesSchema } from "../../src/ranking/scoringPreferences.ts";

test("defaults to quality first, then Spanish and English", () => {
  expect(scoringPreferencesSchema.parse({})).toEqual({
    weights: { quality: 45, language: 15, latency: 15, ads: 15, stability: 10 },
    preferredLanguages: ["es", "en"],
  });
});

test("changes only the weights it is given", () => {
  const { weights, preferredLanguages } = scoringPreferencesSchema.parse({
    weights: { language: 50 },
  });

  expect(weights).toEqual({
    quality: 45,
    language: 50,
    latency: 15,
    ads: 15,
    stability: 10,
  });
  expect(preferredLanguages).toEqual(["es", "en"]);
});

test("changes the languages without touching the weights", () => {
  const { weights, preferredLanguages } = scoringPreferencesSchema.parse({
    preferredLanguages: ["pt"],
  });

  expect(preferredLanguages).toEqual(["pt"]);
  expect(weights.quality).toBe(45);
});

test("accepts an empty list of languages and a weight of zero", () => {
  const parsed = scoringPreferencesSchema.parse({
    weights: { ads: 0 },
    preferredLanguages: [],
  });

  expect(parsed.weights.ads).toBe(0);
  expect(parsed.preferredLanguages).toEqual([]);
});

test("gives each parse its own list of languages", () => {
  const first = scoringPreferencesSchema.parse({});
  first.preferredLanguages.push("fr");

  expect(scoringPreferencesSchema.parse({}).preferredLanguages).toEqual([
    "es",
    "en",
  ]);
});

test.each([
  ["a negative weight", { weights: { quality: -1 } }],
  ["an infinite weight", { weights: { quality: Infinity } }],
  ["a weight that is not a number", { weights: { quality: Number.NaN } }],
  [
    "all weights at zero",
    {
      weights: { quality: 0, language: 0, latency: 0, ads: 0, stability: 0 },
    },
  ],
  ["an unknown weight", { weights: { qualty: 10 } }],
  ["an unknown preference", { weight: { quality: 10 } }],
  ["an uppercase language", { preferredLanguages: ["ES"] }],
  ["a repeated language", { preferredLanguages: ["es", "en", "es"] }],
])("rejects %s", (_name, input) => {
  expect(scoringPreferencesSchema.safeParse(input).success).toBe(false);
});
