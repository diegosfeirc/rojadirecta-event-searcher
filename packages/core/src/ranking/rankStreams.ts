import type { Stream } from "../domain/Stream.ts";
import { scoreStream, type SourceHistory } from "./scoreStream.ts";
import type { ScoringPreferences } from "./scoringPreferences.ts";

export interface RankOptions {
  /** Defaults to `scoringPreferencesSchema.parse({})`. */
  preferences?: ScoringPreferences;
  /** The history of each source by its id. A source that is missing has an unknown stability. */
  histories?: ReadonlyMap<string, SourceHistory>;
}

/**
 * Scores the streams and sorts them from the best to the worst.
 *
 * The result is made of copies with their `score` set, replacing one that came
 * with them. The input is left as it is. Streams with the same score keep their
 * order, which is the priority of their sources, so the sort never reshuffles
 * a tie.
 */
export const rankStreams = (
  streams: readonly Stream[],
  { preferences, histories }: RankOptions = {},
): Stream[] =>
  streams
    .map((stream) => ({
      ...stream,
      score: scoreStream(stream, {
        preferences,
        history: histories?.get(stream.sourceId),
      }),
    }))
    .sort((a, b) => b.score - a.score);
