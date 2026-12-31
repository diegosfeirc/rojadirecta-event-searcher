import { streamSchema, type Stream } from "@event-searcher/core";
import type { streams } from "../schema.ts";

/** @throws ZodError when the row does not hold a valid stream */
export const toStream = (row: typeof streams.$inferSelect): Stream =>
  streamSchema.parse({
    url: row.url,
    sourceId: row.sourceId,
    type: row.type,
    language: row.language ?? undefined,
    quality: row.quality ?? undefined,
    latencyMs: row.latencyMs ?? undefined,
    adCount: row.adCount ?? undefined,
    score: row.score ?? undefined,
  });
