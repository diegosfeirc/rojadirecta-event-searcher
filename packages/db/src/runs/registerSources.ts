import { inBatches } from "../batches.ts";
import { sources, type Database } from "../schema.ts";

/**
 * Adds the sources that the database does not know yet. Call it before a
 * transaction and not inside: two of them that add the same source would wait
 * for each other. Sorted for the same reason.
 */
export const registerSources = async (
  db: Database,
  sourceIds: Iterable<string>,
): Promise<void> => {
  const rows = [...new Set(sourceIds)].sort().map((id) => ({ id }));
  for (const batch of inBatches(rows)) {
    await db.insert(sources).values(batch).onConflictDoNothing();
  }
};
