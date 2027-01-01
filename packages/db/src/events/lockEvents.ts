import { sql } from "drizzle-orm";
import type { Database } from "../schema.ts";

/** Any number, as long as nothing else in this database locks the same one. */
const EVENTS_LOCK = 31_001;

/**
 * Waits for its turn to add, merge or delete events, until the end of the
 * transaction. Rows alone are not enough: two saves could insert the same
 * match at once, and there is no row to lock yet.
 *
 * Whoever takes it does it first. The order for everyone is this lock, then
 * rows of `events`, then references and streams, so nobody waits in a circle.
 */
export const lockEvents = async (transaction: Database): Promise<void> => {
  await transaction.execute(sql`SELECT pg_advisory_xact_lock(${EVENTS_LOCK})`);
};
