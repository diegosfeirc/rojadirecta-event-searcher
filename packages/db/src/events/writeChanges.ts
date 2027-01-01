import { and, desc, notExists, eq, sql } from "drizzle-orm";
import { inBatches } from "../batches.ts";
import { isOneOf } from "../isOneOf.ts";
import { events, eventSources, streams, type Database } from "../schema.ts";
import type { Reconciliation } from "./reconcileEvents.ts";
import type { StoredEvent } from "./storedEvent.ts";

/**
 * Writes what `reconcileEvents` decided, inside a transaction that has locked
 * the events. It keeps one rule: every stream comes from a source that has a
 * reference in its event.
 */
export const writeChanges = async (
  tx: Database,
  { inserted, updated, merged, withdrawn }: Reconciliation,
  now: Date,
): Promise<void> => {
  const written = [...inserted, ...updated];
  const kept = updated.map(({ id }) => id);
  const absorbed = merged.map(({ from }) => from);

  await upsertEvents(tx, written, now);
  // All out before any goes in, because one may move between two events.
  await tx
    .delete(eventSources)
    .where(isOneOf(eventSources.eventId, [...kept, ...absorbed]));
  await insertReferences(tx, written);

  await deleteOrphanStreams(tx, kept);
  await moveStreams(tx, merged, updated);
  await tx
    .delete(events)
    .where(isOneOf(events.id, [...withdrawn, ...absorbed]));
};

const upsertEvents = async (
  tx: Database,
  written: readonly StoredEvent[],
  now: Date,
) => {
  const rows = written.map((event) => ({
    id: event.id,
    sport: event.sport,
    title: event.title,
    teams: event.teams,
    league: event.league,
    leagueCountry: event.leagueCountry,
    startsAt: event.startsAt,
    createdAt: now,
    updatedAt: now,
  }));
  for (const batch of inBatches(rows)) {
    await tx
      .insert(events)
      .values(batch)
      .onConflictDoUpdate({
        target: events.id,
        set: {
          sport: sql`excluded.sport`,
          title: sql`excluded.title`,
          teams: sql`excluded.teams`,
          league: sql`excluded.league`,
          leagueCountry: sql`excluded.league_country`,
          startsAt: sql`excluded.starts_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }
};

const insertReferences = async (
  tx: Database,
  written: readonly StoredEvent[],
) => {
  const rows = written.flatMap(({ id, sources }) =>
    sources.map(({ sourceId, externalId }, position) => ({
      sourceId,
      externalId,
      eventId: id,
      position,
    })),
  );
  for (const batch of inBatches(rows)) {
    await tx.insert(eventSources).values(batch);
  }
};

/** Streams of the sources that have no reference left in their event. */
const deleteOrphanStreams = (tx: Database, eventIds: readonly string[]) =>
  tx.delete(streams).where(
    and(
      isOneOf(streams.eventId, eventIds),
      notExists(
        tx
          .select({ found: sql`1` })
          .from(eventSources)
          .where(
            and(
              eq(eventSources.eventId, streams.eventId),
              eq(eventSources.sourceId, streams.sourceId),
            ),
          ),
      ),
    ),
  );

/** Gives the streams of the merged events to the one that stays, before they are deleted with theirs. */
const moveStreams = async (
  tx: Database,
  merged: Reconciliation["merged"],
  updated: readonly StoredEvent[],
) => {
  if (merged.length === 0) return;
  const targets = new Map(merged.map(({ from, into }) => [from, into]));
  const references = new Set(
    updated.flatMap(({ id, sources }) =>
      sources.map(({ sourceId }) => `${id} ${sourceId}`),
    ),
  );
  const found = await tx
    .select()
    .from(streams)
    .where(isOneOf(streams.eventId, [...targets.keys()]))
    .orderBy(desc(streams.updatedAt), streams.position);

  // Two merged events may have the same URL, and an insert cannot touch a row twice.
  const moved = new Map<string, typeof streams.$inferInsert>();
  for (const stream of found) {
    const eventId = targets.get(stream.eventId) ?? stream.eventId;
    if (!references.has(`${eventId} ${stream.sourceId}`)) continue;
    const key = `${eventId} ${stream.url}`;
    const newer = moved.get(key);
    moved.set(key, {
      eventId,
      url: stream.url,
      sourceId: newer?.sourceId ?? stream.sourceId,
      type: newer?.type ?? stream.type,
      position: newer?.position ?? stream.position,
      createdAt: newer?.createdAt ?? stream.createdAt,
      updatedAt: newer?.updatedAt ?? stream.updatedAt,
      language: newer?.language ?? stream.language,
      quality: newer?.quality ?? stream.quality,
      latencyMs: newer?.latencyMs ?? stream.latencyMs,
      adCount: newer?.adCount ?? stream.adCount,
      score: newer?.score ?? stream.score,
    });
  }
  for (const batch of inBatches([...moved.values()])) {
    await tx
      .insert(streams)
      .values(batch)
      // A URL that the event already had keeps its data, and only gets the
      // measurements it lacks.
      .onConflictDoUpdate({
        target: [streams.eventId, streams.urlHash],
        set: {
          language: sql`COALESCE(${streams.language}, excluded.language)`,
          quality: sql`COALESCE(${streams.quality}, excluded.quality)`,
          latencyMs: sql`COALESCE(${streams.latencyMs}, excluded.latency_ms)`,
          adCount: sql`COALESCE(${streams.adCount}, excluded.ad_count)`,
          score: sql`COALESCE(${streams.score}, excluded.score)`,
        },
      });
  }
};
