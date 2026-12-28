import { z } from "zod";
import { languageSchema } from "../domain/Stream.ts";

/** Finite, because Infinity would make every other criterion count for nothing. */
const weightSchema = z.number().nonnegative();

/**
 * How much each criterion counts. Only the proportions matter, so the weights
 * need not add up to 100. A weight of 0 turns its criterion off.
 */
const weightsSchema = z
  .strictObject({
    quality: weightSchema.default(45),
    language: weightSchema.default(15),
    latency: weightSchema.default(15),
    ads: weightSchema.default(15),
    stability: weightSchema.default(10),
  })
  .refine((weights) => Object.values(weights).some((weight) => weight > 0), {
    message: "At least one weight must be greater than zero",
  });

/**
 * What the visitor cares about when choosing a stream. Parse it to fill in the
 * defaults: quality first, then Spanish and English. An unknown key is an
 * error, so a typo cannot silently leave a weight at its default.
 */
export const scoringPreferencesSchema = z.strictObject({
  weights: weightsSchema.prefault({}),
  /**
   * ISO 639-1, from the most to the least preferred. A language that is not
   * listed scores zero, and an empty list means no preference.
   */
  preferredLanguages: z
    .array(languageSchema)
    .refine((languages) => new Set(languages).size === languages.length, {
      message: "A language can be listed only once",
    })
    .default(() => ["es", "en"]),
});

/**
 * The parsed preferences. Build them with `scoringPreferencesSchema`: the
 * scoring trusts them, so a value made by hand skips the checks.
 */
export type ScoringPreferences = z.output<typeof scoringPreferencesSchema>;
