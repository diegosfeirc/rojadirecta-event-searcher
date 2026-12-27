import type { Stream } from "../domain/Stream.ts";
import {
  scoringPreferencesSchema,
  type ScoringPreferences,
} from "./scoringPreferences.ts";

/** How often a source worked, counted over its recent runs. */
export interface SourceHistory {
  ok: number;
  failed: number;
}

export interface ScoreOptions {
  /** Defaults to `scoringPreferencesSchema.parse({})`. */
  preferences?: ScoringPreferences;
  /** The runs of the source of the stream. Without it the stability is unknown. */
  history?: SourceHistory;
}

/** A video this tall or taller has the best quality score: more pixels do not make it better to watch. */
const FULL_QUALITY_HEIGHT = 1080;
/** The latency, in milliseconds, at which the latency score falls to half. */
const HALF_SCORE_LATENCY_MS = 3000;
/** The number of ads at which the ads score falls to half. */
const HALF_SCORE_AD_COUNT = 3;
/** What a criterion scores when its data is missing: better than bad data, worse than good. */
const UNKNOWN_SCORE = 0.5;

const DEFAULT_PREFERENCES = scoringPreferencesSchema.parse({});

type Criterion = keyof ScoringPreferences["weights"];

interface Context {
  preferredLanguages: readonly string[];
  history: SourceHistory;
}

/** Each score is from 0 to 1. A criterion with no entry here does not compile. */
const CRITERIA: Record<
  Criterion,
  (stream: Stream, context: Context) => number
> = {
  quality: ({ quality }) =>
    quality === undefined
      ? UNKNOWN_SCORE
      : Math.min(quality / FULL_QUALITY_HEIGHT, 1),
  language: ({ language }, { preferredLanguages }) => {
    const count = preferredLanguages.length;
    if (count === 0) return UNKNOWN_SCORE;
    // Half of the last preferred language, so it never ties with one of the list.
    if (language === undefined) return 1 / (2 * count);
    const position = preferredLanguages.indexOf(language);
    return position === -1 ? 0 : 1 - position / count;
  },
  latency: ({ latencyMs }) =>
    latencyMs === undefined
      ? UNKNOWN_SCORE
      : 1 / (1 + latencyMs / HALF_SCORE_LATENCY_MS),
  ads: ({ adCount }) =>
    adCount === undefined
      ? UNKNOWN_SCORE
      : 1 / (1 + adCount / HALF_SCORE_AD_COUNT),
  // Starts at 0.5 and moves with the evidence, so one success of one run does
  // not beat 95 of 100.
  stability: (_stream, { history: { ok, failed } }) =>
    (ok + 1) / (ok + failed + 2),
};

/**
 * Scores a stream from 0 to 1, the weighted average of its criteria: quality,
 * language, latency, ads and the stability of its source. The criteria follow
 * the weights of the preferences, so only their proportions matter.
 *
 * Data that is not known scores 0.5, so it beats bad data and loses to good
 * data: a stream of which only the language is known does not beat a measured
 * 1080p. The exception is an unknown language, which scores half of the last
 * preferred one.
 *
 * `preferences` come already checked from `scoringPreferencesSchema`, so they
 * are not validated again.
 */
export const scoreStream = (
  stream: Stream,
  { preferences = DEFAULT_PREFERENCES, history }: ScoreOptions = {},
): number => {
  const context: Context = {
    preferredLanguages: preferences.preferredLanguages,
    history: history ?? { ok: 0, failed: 0 },
  };
  let weighted = 0;
  let totalWeight = 0;
  for (const [criterion, score] of Object.entries(CRITERIA) as [
    Criterion,
    (typeof CRITERIA)[Criterion],
  ][]) {
    const weight = preferences.weights[criterion];
    weighted += weight * score(stream, context);
    totalWeight += weight;
  }
  return weighted / totalWeight;
};
