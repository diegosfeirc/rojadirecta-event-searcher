import type { SourceHistory } from "@event-searcher/core";
import { gte, sql } from "drizzle-orm";
import { sourceRuns, type Database } from "../schema.ts";

/** How the sources have been doing. The other stores save the runs. */
export class RunStore {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * How often each source worked since that instant, for `rankStreams`. The
   * last 24 hours are a good start: enough runs, and an old outage is forgotten.
   */
  async histories(since: Date): Promise<Map<string, SourceHistory>> {
    const count = (status: "ok" | "failed") =>
      sql<number>`count(*) FILTER (WHERE ${sourceRuns.status} = ${status})`.mapWith(
        Number,
      );
    const rows = await this.db
      .select({
        sourceId: sourceRuns.sourceId,
        ok: count("ok"),
        failed: count("failed"),
      })
      .from(sourceRuns)
      .where(gte(sourceRuns.ranAt, since))
      .groupBy(sourceRuns.sourceId);
    return new Map(
      rows.map(({ sourceId, ok, failed }) => [sourceId, { ok, failed }]),
    );
  }
}
