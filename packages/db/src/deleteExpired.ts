import { lt } from "drizzle-orm";
import { lockEvents } from "./events/lockEvents.ts";
import { events, sourceRuns, type Database } from "./schema.ts";

const HOUR_MS = 60 * 60_000;

/** Long enough for a match that ended, a delay and a day to look back. */
export const DEFAULT_EVENT_TTL_MS = 48 * HOUR_MS;
export const DEFAULT_RUN_TTL_MS = 7 * 24 * HOUR_MS;

export interface DeleteExpiredOptions {
  now: Date;
  /** How long an event stays, with its streams, after its start. */
  eventTtlMs?: number;
  runTtlMs?: number;
}

/** Deletes the events that started too long ago, with their streams, and the old runs. Gives how many of each. */
export const deleteExpired = (
  db: Database,
  {
    now,
    eventTtlMs = DEFAULT_EVENT_TTL_MS,
    runTtlMs = DEFAULT_RUN_TTL_MS,
  }: DeleteExpiredOptions,
): Promise<{ events: number; runs: number }> =>
  db.transaction(async (tx) => {
    await lockEvents(tx);
    const oldEvents = await tx
      .delete(events)
      .where(lt(events.startsAt, new Date(now.getTime() - eventTtlMs)))
      .returning({ id: events.id });
    const oldRuns = await tx
      .delete(sourceRuns)
      .where(lt(sourceRuns.ranAt, new Date(now.getTime() - runTtlMs)))
      .returning({ id: sourceRuns.id });
    return { events: oldEvents.length, runs: oldRuns.length };
  });
