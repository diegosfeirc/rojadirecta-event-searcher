import { randomUUID } from "node:crypto";
import type {
  AggregatedEvents,
  SportsEvent,
  TimeRange,
} from "@event-searcher/core";
import { and, asc, between, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { isOneOf } from "../isOneOf.ts";
import { insertRuns } from "../runs/insertRuns.ts";
import { registerSources } from "../runs/registerSources.ts";
import { events, eventSources, type Database } from "../schema.ts";
import { lockEvents } from "./lockEvents.ts";
import { reconcileEvents, type Reconciliation } from "./reconcileEvents.ts";
import { toStoredEvents, type StoredEvent } from "./storedEvent.ts";
import { writeChanges } from "./writeChanges.ts";

export interface SaveEventsOptions {
  /** The range that the sources were asked for. */
  range: TimeRange;
  now: Date;
}

/** What a save did, for the logs. */
export interface SavedEvents {
  inserted: number;
  updated: number;
  /** Stored events that were joined to another one. */
  merged: number;
  /** Events deleted because no source lists them any more. */
  withdrawn: number;
  /** Sources whose missing events were kept, and why. */
  sourcesKept: Reconciliation["sourcesKept"];
}

/**
 * How far from an event of the answer a stored one is still loaded. It only
 * has to be wider than the 30 minutes that the rule of core allows.
 */
const NEARBY_MS = 60 * 60_000;

/** The events of the database, each with the same id for as long as it lives. */
export class EventStore {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Saves an answer of the aggregator, whole or not at all. Saving it twice
   * changes nothing, except that each one leaves its runs.
   *
   * Calls at the same time wait for each other, so the data is never corrupt.
   * But the last one to arrive wins, even with an older answer: whoever asks
   * the sources must not start a round before the previous one is saved.
   */
  async save(
    answer: AggregatedEvents,
    { range, now }: SaveEventsOptions,
  ): Promise<SavedEvents> {
    await registerSources(this.db, [
      ...answer.runs.map(({ sourceId }) => sourceId),
      ...answer.events.flatMap((event) =>
        event.sources.map(({ sourceId }) => sourceId),
      ),
    ]);
    return this.db.transaction(async (tx) => {
      await lockEvents(tx);
      const stored = await lockCandidates(tx, answer.events, range);
      const changes = reconcileEvents(answer, stored, {
        range,
        now,
        createId: randomUUID,
      });
      await writeChanges(tx, changes, now);
      await insertRuns(tx, answer.runs, { kind: "events", ranAt: now });
      return {
        inserted: changes.inserted.length,
        updated: changes.updated.length,
        merged: changes.merged.length,
        withdrawn: changes.withdrawn.length,
        sourcesKept: changes.sourcesKept,
      };
    });
  }

  /** The events that start in the range, sorted by start time. */
  async list({ from, to }: TimeRange): Promise<StoredEvent[]> {
    return readEvents(
      this.db,
      and(gte(events.startsAt, from), lt(events.startsAt, to)),
      [asc(events.startsAt)],
    );
  }

  /** The event with that id, which may come from a URL: any text is fine. */
  async find(id: string): Promise<StoredEvent | undefined> {
    if (!z.uuid().safeParse(id).success) return undefined;
    const [event] = await readEvents(this.db, eq(events.id, id));
    return event;
  }
}

/** In a single query, so that a save in the middle never leaves an event without its references. */
const readEvents = async (
  db: Database,
  where: SQL | undefined,
  order: SQL[] = [],
): Promise<StoredEvent[]> =>
  toStoredEvents(
    await db
      .select({
        event: events,
        reference: {
          sourceId: eventSources.sourceId,
          externalId: eventSources.externalId,
        },
      })
      .from(events)
      .innerJoin(eventSources, eq(eventSources.eventId, events.id))
      .where(where)
      .orderBy(...order, asc(events.id), asc(eventSources.position)),
  );

/**
 * Locks and reads the stored events that the answer could change, the oldest
 * first. The lock keeps their streams still too: see `StreamStore.save`.
 */
const lockCandidates = async (
  tx: Database,
  answer: readonly SportsEvent[],
  range: TimeRange,
): Promise<StoredEvent[]> => {
  const references = answer.flatMap(({ sources }) => sources);
  const locked = await tx
    .select({ id: events.id })
    .from(events)
    .where(
      or(
        and(gte(events.startsAt, range.from), lt(events.startsAt, range.to)),
        startsNear(answer),
        // Two arrays and not a list of pairs, which would have no fixed limit
        // of parameters.
        sql`${events.id} IN (
          SELECT ${eventSources.eventId} FROM ${eventSources}
          JOIN unnest(
            ${sql.param(references.map(({ sourceId }) => sourceId))}::text[],
            ${sql.param(references.map(({ externalId }) => externalId))}::text[]
          ) AS listed (source_id, external_id)
          ON ${eventSources.sourceId} = listed.source_id
          AND ${eventSources.externalId} = listed.external_id
        )`,
      ),
    )
    .orderBy(asc(events.id))
    .for("update");
  return readEvents(
    tx,
    isOneOf(
      events.id,
      locked.map(({ id }) => id),
    ),
    [asc(events.createdAt)],
  );
};

/** Whether a stored event starts close enough to the answer to be one of it. */
const startsNear = (answer: readonly SportsEvent[]): SQL | undefined => {
  let first = Infinity;
  let last = -Infinity;
  for (const { startsAt } of answer) {
    first = Math.min(first, startsAt.getTime());
    last = Math.max(last, startsAt.getTime());
  }
  if (answer.length === 0) return undefined;
  return between(
    events.startsAt,
    new Date(first - NEARBY_MS),
    new Date(last + NEARBY_MS),
  );
};
