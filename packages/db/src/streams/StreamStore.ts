import type { AggregatedStreams, Stream } from "@event-searcher/core";
import { and, asc, eq, min, not, sql } from "drizzle-orm";
import { z } from "zod";
import { inBatches } from "../batches.ts";
import { isOneOf } from "../isOneOf.ts";
import { canWithdraw } from "../runs/canWithdraw.ts";
import { insertRuns } from "../runs/insertRuns.ts";
import { registerSources } from "../runs/registerSources.ts";
import { events, eventSources, streams, type Database } from "../schema.ts";
import { toStream } from "./storedStream.ts";

export interface SaveStreamsOptions {
  now: Date;
}

/** The streams of the events of the database. */
export class StreamStore {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Saves the streams that the aggregator found for a stored event, whole or
   * not at all.
   *
   * - A measurement that is missing keeps the one that was stored: not every
   *   round opens the stream. The score is always replaced.
   * - A stream that is missing is deleted only when its source gave a clean
   *   answer with other streams. Adapters answer `[]` for an event that left
   *   the page, even while it is still live.
   * - The event may have changed while its streams were being looked for. The
   *   ones of a source that no longer lists it are left out, and if it is gone
   *   only the runs are saved.
   *
   * @param eventId the id of a stored event, never the one of the domain
   */
  async save(
    eventId: string,
    { streams: found, runs }: AggregatedStreams,
    { now }: SaveStreamsOptions,
  ): Promise<void> {
    await registerSources(this.db, [
      ...runs.map(({ sourceId }) => sourceId),
      ...found.map(({ sourceId }) => sourceId),
    ]);
    await this.db.transaction(async (tx) => {
      // Every change of the references locks the row of the event first, so
      // they stay still from here on.
      const [event] = await tx
        .select({ id: events.id })
        .from(events)
        .where(eq(events.id, eventId))
        .for("update");
      if (event) {
        const listedBy = await readSourceIds(tx, eventId);
        const kept = found.filter(({ sourceId }) => listedBy.has(sourceId));
        await upsertStreams(tx, eventId, kept, now);
        await deleteMissing(tx, eventId, {
          urls: kept.map(({ url }) => url),
          sourceIds: runs.filter(canWithdraw).map(({ sourceId }) => sourceId),
        });
      }
      await insertRuns(tx, runs, { kind: "streams", ranAt: now });
    });
  }

  /**
   * The streams of an event in the order of its sources, which is what
   * `rankStreams` expects. None if the event does not exist. The id may come
   * from a URL: any text is fine.
   */
  async list(eventId: string): Promise<Stream[]> {
    if (!z.uuid().safeParse(eventId).success) return [];
    const priority = this.db
      .select({
        sourceId: eventSources.sourceId,
        position: min(eventSources.position).as("priority"),
      })
      .from(eventSources)
      .where(eq(eventSources.eventId, eventId))
      .groupBy(eventSources.sourceId)
      .as("priorities");
    const rows = await this.db
      .select({ stream: streams })
      .from(streams)
      .innerJoin(priority, eq(priority.sourceId, streams.sourceId))
      .where(eq(streams.eventId, eventId))
      .orderBy(
        asc(priority.position),
        asc(streams.position),
        asc(streams.urlHash),
      );
    return rows.map(({ stream }) => toStream(stream));
  }
}

const readSourceIds = async (tx: Database, eventId: string) => {
  const rows = await tx
    .selectDistinct({ sourceId: eventSources.sourceId })
    .from(eventSources)
    .where(eq(eventSources.eventId, eventId));
  return new Set(rows.map(({ sourceId }) => sourceId));
};

const upsertStreams = async (
  tx: Database,
  eventId: string,
  found: readonly Stream[],
  now: Date,
) => {
  const rows = new Map<string, typeof streams.$inferInsert>();
  for (const [position, stream] of found.entries()) {
    // An insert cannot touch a row twice. The first one wins, as in the aggregator.
    if (rows.has(stream.url)) continue;
    rows.set(stream.url, {
      eventId,
      url: stream.url,
      sourceId: stream.sourceId,
      type: stream.type,
      position,
      language: stream.language,
      quality: stream.quality,
      latencyMs: stream.latencyMs,
      adCount: stream.adCount,
      score: stream.score,
      createdAt: now,
      updatedAt: now,
    });
  }
  for (const batch of inBatches([...rows.values()])) {
    await tx
      .insert(streams)
      .values(batch)
      .onConflictDoUpdate({
        target: [streams.eventId, streams.urlHash],
        set: {
          sourceId: sql`excluded.source_id`,
          type: sql`excluded.type`,
          position: sql`excluded.position`,
          language: sql`COALESCE(excluded.language, ${streams.language})`,
          quality: sql`COALESCE(excluded.quality, ${streams.quality})`,
          latencyMs: sql`COALESCE(excluded.latency_ms, ${streams.latencyMs})`,
          adCount: sql`COALESCE(excluded.ad_count, ${streams.adCount})`,
          score: sql`excluded.score`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }
};

/** Deletes the streams of those sources, except the ones with those URLs. */
const deleteMissing = (
  tx: Database,
  eventId: string,
  { urls, sourceIds }: { urls: string[]; sourceIds: string[] },
) =>
  tx
    .delete(streams)
    .where(
      and(
        eq(streams.eventId, eventId),
        isOneOf(streams.sourceId, sourceIds),
        not(isOneOf(streams.url, urls)),
      ),
    );
