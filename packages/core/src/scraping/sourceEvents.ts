import type { TimeRange } from "../domain/SourceProvider.ts";
import { createEventId, type SportsEvent } from "../domain/SportsEvent.ts";
import type { Stream } from "../domain/Stream.ts";

/** Keeps only events starting in `[range.from, range.to)`. */
export const filterEventsInRange = (
  events: readonly SportsEvent[],
  range: TimeRange,
): SportsEvent[] => {
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();
  return events.filter((event) => {
    const startMs = event.startsAt.getTime();
    return startMs >= fromMs && startMs < toMs;
  });
};

export interface ParsedSchedule {
  events: SportsEvent[];
  streamsByEventId: Map<string, Stream[]>;
}

/** The first stream of each URL. */
export const uniqueStreams = (streams: readonly Stream[]): Stream[] => {
  const byUrl = new Map<string, Stream>();
  for (const stream of streams) {
    if (!byUrl.has(stream.url)) byUrl.set(stream.url, stream);
  }
  return [...byUrl.values()];
};

/** Returns distinct streams belonging to `sourceId`'s references in `event`. */
export const selectStreamsForEvent = (
  event: SportsEvent,
  sourceId: string,
  streamsByEventId: ReadonlyMap<string, readonly Stream[]>,
): Stream[] =>
  uniqueStreams(
    event.sources
      .filter((ref) => ref.sourceId === sourceId)
      .flatMap((ref) => streamsByEventId.get(createEventId(ref)) ?? []),
  );
