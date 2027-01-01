import { sql } from "drizzle-orm";
import { expect } from "vitest";
import {
  events,
  eventSources,
  sources,
  streams,
  type Database,
} from "../../src/schema.ts";

/** Everything that a second save of the same answer must leave as it is. */
export const readRows = async (db: Database) => ({
  sources: await db.select().from(sources).orderBy(sources.id),
  events: await db.select().from(events).orderBy(events.id),
  references: await db
    .select()
    .from(eventSources)
    .orderBy(eventSources.sourceId, eventSources.externalId),
  streams: await db
    .select()
    .from(streams)
    .orderBy(streams.eventId, streams.urlHash),
});

/**
 * Fails when a stream comes from a source with no reference in its event, or an
 * event has no references.
 */
export const expectConsistent = async (db: Database) => {
  const orphans = await db
    .select({ url: streams.url })
    .from(streams)
    .where(
      sql`(${streams.eventId}, ${streams.sourceId}) NOT IN (
        SELECT ${eventSources.eventId}, ${eventSources.sourceId} FROM ${eventSources}
      )`,
    );
  expect(orphans).toEqual([]);
  const unlisted = await db
    .select({ title: events.title })
    .from(events)
    .where(
      sql`${events.id} NOT IN (SELECT ${eventSources.eventId} FROM ${eventSources})`,
    );
  expect(unlisted).toEqual([]);
};
