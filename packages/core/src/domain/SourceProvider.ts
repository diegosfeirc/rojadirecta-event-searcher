import type { SportsEvent } from "./SportsEvent.ts";
import type { Stream } from "./Stream.ts";

/** Events that start in `[from, to)`. */
export interface TimeRange {
  from: Date;
  to: Date;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

/**
 * What every source of events implements, one per website.
 *
 * Rules for each implementation:
 * - If it cannot read the site, it rejects with an error. `[]` means "I read it
 *   and there was nothing", so an outage never looks like a day without matches.
 * - Honoring `signal` is mandatory, even if it was already aborted: it stops
 *   the work and rejects with `signal.reason`.
 * - `getStreams` uses only the references of its own source in `event.sources`.
 * - The range filters by start time, so whoever wants matches that are already
 *   live must ask from some hours earlier.
 */
export interface SourceProvider {
  /** Matches `sourceId` in the references and streams of this source. */
  readonly id: string;
  listEvents(
    range: TimeRange,
    options?: RequestOptions,
  ): Promise<SportsEvent[]>;
  getStreams(event: SportsEvent, options?: RequestOptions): Promise<Stream[]>;
}
