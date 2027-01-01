import pLimit, { type LimitFunction } from "p-limit";
import type { z } from "zod";
import type {
  RequestOptions,
  SourceProvider,
  TimeRange,
} from "../domain/SourceProvider.ts";
import { sportsEventSchema, type SportsEvent } from "../domain/SportsEvent.ts";
import { streamSchema, type Stream } from "../domain/Stream.ts";
import { ScraperError, SourceTimeoutError } from "../errors.ts";
import { normalizeLeague } from "../names/normalizeLeague.ts";
import { isSameEvent, type SameEventRule } from "../names/isSameEvent.ts";
import { mergeEvents } from "./mergeEvents.ts";
import { withDeadline } from "../time/withDeadline.ts";

export const DEFAULT_CONCURRENCY = 4;
export const DEFAULT_TIMEOUT_MS = 30_000;

export interface AggregatedSource {
  provider: SourceProvider;
  /** Limit for each query to this source, not counting its wait for a turn. */
  timeoutMs?: number;
}

export interface AggregatorOptions {
  /** How many queries run at once, among all the calls to the aggregator. */
  concurrency?: number;
  /** Decides which events of different sources are the same match. */
  isSameEvent?: SameEventRule;
}

/** How one source did in one call. */
export type SourceRun = {
  sourceId: string;
  /** From the moment the source got its turn. */
  durationMs: number;
} & (
  | {
      status: "ok";
      /** Valid items the source gave, before merging or removing repeated ones. */
      accepted: number;
      /** Items dropped because they were invalid or named another source. */
      discarded: number;
    }
  | { status: "failed"; error: Error }
);

export interface AggregatedEvents {
  /** Sorted by start time. */
  events: SportsEvent[];
  /** One per source, in the order of the sources. */
  runs: SourceRun[];
}

export interface AggregatedStreams {
  /** In the order of the sources, not by quality. */
  streams: Stream[];
  /** One per source that was asked, in the order of the sources. */
  runs: SourceRun[];
}

/** What to ask every source, and how to check what it answers. */
interface Query<T> {
  ask: (provider: SourceProvider, options: RequestOptions) => Promise<T[]>;
  schema: z.ZodType<T>;
  sourceIdsOf: (item: T) => string[];
}

interface SourceResult<T> {
  items: T[];
  run: SourceRun;
}

/**
 * Asks several sources at once and gives a single answer, plus a report of how
 * each source did. The order of the sources is their priority.
 *
 * A source that fails or takes too long never breaks a call: it only ends as
 * `failed` in `runs`. If all of them fail the list is empty, so look at `runs`
 * to tell an outage from a day without matches.
 *
 * What whoever uses the answer must know:
 * - The `id` of a merged event is the one of its first source that answered, so
 *   it can change from one call to the next. To recognize a stored event,
 *   compare its `sources`, never its `id`.
 * - What is missing from a source whose run failed was not deleted. Keep the
 *   references, streams and fields it gave before.
 * - A source that hangs keeps its turn until its time runs out, and a call ends
 *   with its slowest source. Many calls at once therefore wait for it too.
 */
export class SourceAggregator {
  private readonly sources: readonly AggregatedSource[];
  private readonly isSameEvent: SameEventRule;
  private readonly limit: LimitFunction;

  /**
   * @param sources only the enabled ones, from the highest priority to the lowest
   * @throws Error when two sources have the same id
   */
  constructor(
    sources: readonly AggregatedSource[],
    options: AggregatorOptions = {},
  ) {
    const ids = new Set<string>();
    for (const { provider } of sources) {
      if (ids.has(provider.id)) {
        throw new Error(`Two sources have the id "${provider.id}".`);
      }
      ids.add(provider.id);
    }
    this.sources = [...sources];
    this.isSameEvent = options.isSameEvent ?? isSameEvent;
    this.limit = pLimit(options.concurrency ?? DEFAULT_CONCURRENCY);
  }

  /**
   * The events of every source in the range, with the same match only once and
   * a single name and country for each league.
   * Rejects only when `signal` aborts, at once and with its reason.
   */
  async listEvents(
    range: TimeRange,
    { signal }: RequestOptions = {},
  ): Promise<AggregatedEvents> {
    const { items, runs } = await this.query(
      this.sources,
      {
        ask: (provider, options) => provider.listEvents(range, options),
        schema: sportsEventSchema,
        sourceIdsOf: (event) => event.sources.map(({ sourceId }) => sourceId),
      },
      signal,
    );
    const events = mergeEvents(items, this.isSameEvent).map(withLeagueName);
    return { events, runs };
  }

  /**
   * The streams of an event, asking only the sources that list it. A URL that
   * several sources give is kept once, from the first of them.
   * Rejects only when `signal` aborts, at once and with its reason.
   */
  async getStreams(
    event: SportsEvent,
    { signal }: RequestOptions = {},
  ): Promise<AggregatedStreams> {
    const listedBy = new Set(event.sources.map(({ sourceId }) => sourceId));
    const { items, runs } = await this.query(
      this.sources.filter(({ provider }) => listedBy.has(provider.id)),
      {
        ask: (provider, options) => provider.getStreams(event, options),
        schema: streamSchema,
        sourceIdsOf: ({ sourceId }) => [sourceId],
      },
      signal,
    );
    const byUrl = new Map<string, Stream>();
    for (const stream of items) {
      if (!byUrl.has(stream.url)) byUrl.set(stream.url, stream);
    }
    return { streams: [...byUrl.values()], runs };
  }

  /** The valid items and the runs of the sources, both in source order. */
  private async query<T>(
    sources: readonly AggregatedSource[],
    query: Query<T>,
    signal: AbortSignal | undefined,
  ): Promise<{ items: T[]; runs: SourceRun[] }> {
    // An abort that already happened would never reach the listener.
    signal?.throwIfAborted();
    // Queries in the queue cannot react to an abort until they get their turn,
    // which other calls may be holding, so the call itself listens too.
    const aborted = Promise.withResolvers<never>();
    const onAbort = () => aborted.reject(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const results = await Promise.race([
        aborted.promise,
        Promise.all(
          sources.map((source) =>
            this.limit(() => runSource(source, query, signal)),
          ),
        ),
      ]);
      return {
        items: results.flatMap(({ items }) => items),
        runs: results.map(({ run }) => run),
      };
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }
}

/** After the merge, because the rule reads the league as its source wrote it. */
const withLeagueName = (event: SportsEvent): SportsEvent => {
  const { league, leagueCountry, sport } = event;
  return league
    ? { ...event, ...normalizeLeague({ league, leagueCountry }, sport) }
    : event;
};

/**
 * Never rejects: every failure ends in the run. When `signal` aborts the call
 * has already rejected on its own, so nobody sees this result.
 */
const runSource = async <T>(
  { provider, timeoutMs = DEFAULT_TIMEOUT_MS }: AggregatedSource,
  query: Query<T>,
  signal: AbortSignal | undefined,
): Promise<SourceResult<T>> => {
  const sourceId = provider.id;
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  try {
    // It also rejects without asking the source if the signal aborted while
    // this query was in the queue.
    const { items, discarded } = await withDeadline(
      async (deadline) =>
        checkAnswer(
          await query.ask(provider, { signal: deadline }),
          query,
          sourceId,
        ),
      {
        timeoutMs,
        timeoutError: () => new SourceTimeoutError(sourceId, timeoutMs),
        signal,
      },
    );
    return {
      items,
      run: {
        sourceId,
        durationMs: elapsed(),
        status: "ok",
        accepted: items.length,
        discarded,
      },
    };
  } catch (error) {
    return {
      items: [],
      run: {
        sourceId,
        durationMs: elapsed(),
        status: "failed",
        error: error as Error, // withDeadline wraps anything else
      },
    };
  }
};

/**
 * Keeps the valid items, as the schema leaves them.
 * @throws ScraperError when there is no list, or nothing in it is valid: the
 * site probably changed, and that must not look like a day without matches
 */
const checkAnswer = <T>(
  answer: unknown, // the type of a provider is a promise, not a guarantee
  { schema, sourceIdsOf }: Query<T>,
  sourceId: string,
): { items: T[]; discarded: number } => {
  if (!Array.isArray(answer)) {
    throw new ScraperError(`Source "${sourceId}" did not answer with a list.`);
  }
  const items: T[] = [];
  let firstProblem: Error | undefined;
  for (const candidate of answer) {
    const { data, error } = schema.safeParse(candidate);
    if (error) firstProblem ??= error;
    else if (sourceIdsOf(data).every((id) => id === sourceId)) items.push(data);
    else firstProblem ??= new Error("An item names another source.");
  }
  if (answer.length > 0 && items.length === 0) {
    throw new ScraperError(
      `Source "${sourceId}" gave ${answer.length} items and none is valid.`,
      { cause: firstProblem },
    );
  }
  return { items, discarded: answer.length - items.length };
};
