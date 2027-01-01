import { describeFailure, type SourceRun } from "@event-searcher/core";
import { inBatches } from "../batches.ts";
import { sourceRuns, type Database, type RunKind } from "../schema.ts";

/** Saves how each source did. The sources must be registered already. */
export const insertRuns = async (
  db: Database,
  runs: readonly SourceRun[],
  { kind, ranAt }: { kind: RunKind; ranAt: Date },
): Promise<void> => {
  const rows = runs.map((run) => ({
    sourceId: run.sourceId,
    kind,
    status: run.status,
    durationMs: run.durationMs,
    ranAt,
    ...(run.status === "ok"
      ? { accepted: run.accepted, discarded: run.discarded }
      : // Postgres refuses a text with a NUL character, which an error may quote.
        { error: describeFailure(run.error).replaceAll("\0", "") }),
  }));
  for (const batch of inBatches(rows)) {
    await db.insert(sourceRuns).values(batch);
  }
};
