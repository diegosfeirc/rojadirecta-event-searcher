import { sportsEventSchema } from "@event-searcher/core";
import { z } from "zod";

/**
 * An event as the database keeps it. It is a `SportsEvent` in every way except
 * its `id`: a uuid that does not change, unlike `<sourceId>:<externalId>`.
 */
export const storedEventSchema = sportsEventSchema.extend({ id: z.uuid() });

export type StoredEvent = z.infer<typeof storedEventSchema>;
