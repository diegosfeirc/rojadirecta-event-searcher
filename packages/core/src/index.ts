export {
  SourceAggregator,
  type AggregatedEvents,
  type AggregatedSource,
  type AggregatedStreams,
  type AggregatorOptions,
  type SourceRun,
} from "./aggregator/SourceAggregator.ts";
export {
  createSameEventRule,
  type SameEventOptions,
  type SameEventRule,
} from "./aggregator/isSameEvent.ts";
export {
  sourceIdSchema,
  sourceReferenceSchema,
  type SourceReference,
} from "./domain/SourceReference.ts";
export type {
  RequestOptions,
  SourceProvider,
  TimeRange,
} from "./domain/SourceProvider.ts";
export {
  createEventId,
  sportSchema,
  sportsEventSchema,
  type Sport,
  type SportsEvent,
} from "./domain/SportsEvent.ts";
export {
  streamSchema,
  streamTypeSchema,
  type Stream,
  type StreamType,
} from "./domain/Stream.ts";
export { rankStreams, type RankOptions } from "./ranking/rankStreams.ts";
export {
  scoreStream,
  type ScoreOptions,
  type SourceHistory,
} from "./ranking/scoreStream.ts";
export {
  scoringPreferencesSchema,
  type ScoringPreferences,
} from "./ranking/scoringPreferences.ts";
export { ConfigError, describeFailure, SourceTimeoutError } from "./errors.ts";
export { normalizeLeague, type LeagueName } from "./names/normalizeLeague.ts";
export { searchEvents, type SearchOptions } from "./search/searchEvents.ts";
export {
  CHILE_TIME_ZONE,
  chileDay,
  formatChileTime,
} from "./time/chileTime.ts";
export { parseSourceTime } from "./time/parseSourceTime.ts";
