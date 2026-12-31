import { sportsEventSchema } from "@event-searcher/core";
import { z } from "zod";
import type { events, eventSources } from "../schema.ts";

/**
 * An event as the database keeps it. It is a `SportsEvent` in every way except
 * its `id`: a uuid that does not change, unlike `<sourceId>:<externalId>`.
 */
export const storedEventSchema = sportsEventSchema.extend({ id: z.uuid() });

export type StoredEvent = z.infer<typeof storedEventSchema>;

/** A row for each reference of an event, with the event repeated. */
export interface EventRow {
  event: typeof events.$inferSelect;
  reference: Pick<typeof eventSources.$inferSelect, "sourceId" | "externalId">;
}

/**
 * One event for each id, in the order of the rows.
 * @throws ZodError when a row does not hold a valid event
 */
export const toStoredEvents = (rows: readonly EventRow[]): StoredEvent[] =>
  [...Map.groupBy(rows, ({ event }) => event.id).values()].map((group) => {
    const [{ event }] = group as [EventRow, ...EventRow[]];
    return storedEventSchema.parse({
      id: event.id,
      sport: event.sport,
      title: event.title,
      teams: event.teams ?? undefined,
      league: event.league ?? undefined,
      leagueCountry: event.leagueCountry ?? undefined,
      startsAt: event.startsAt,
      sources: group.map(({ reference }) => reference),
    });
  });
