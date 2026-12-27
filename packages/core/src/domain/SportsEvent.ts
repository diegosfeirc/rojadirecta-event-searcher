import { z } from "zod";
import {
  sourceReferenceSchema,
  type SourceReference,
} from "./SourceReference.ts";

const text = z.string().trim().min(1);

/** A closed list, so that sources can be compared and filtered by exact sport. */
export const sportSchema = z.enum([
  "football", // association football, called soccer in some countries
  "american-football",
  "baseball",
  "basketball",
  "boxing",
  "cricket",
  "handball",
  "ice-hockey",
  "mma",
  "motorsport",
  "rugby",
  "tennis",
  "volleyball",
  "other", // adapters map every sport they do not know to this one
]);

export type Sport = z.infer<typeof sportSchema>;

/** One sports event, as one or more sources list it. */
export const sportsEventSchema = z.object({
  /** `<sourceId>:<externalId>`: build it with {@link createEventId}. */
  id: text.regex(/^[a-z0-9-]+:.+/),
  sport: sportSchema,
  title: text,
  /** Both sides (teams or players) in the order of the source. Absent when the event has no two sides, like a race. */
  teams: z.tuple([text, text]).optional(),
  league: text.optional(),
  /**
   * An absolute instant. A site that shows a time without a time zone must be
   * converted by its provider: `new Date("2026-12-12T15:00")` reads it in the
   * time zone of the machine.
   */
  startsAt: z.date(),
  /** Never empty: an event always comes from at least one source. */
  sources: z.tuple([sourceReferenceSchema], sourceReferenceSchema),
});

export type SportsEvent = z.infer<typeof sportsEventSchema>;

/** The id of an event that one source lists, so that two sources never clash. */
export const createEventId = ({
  sourceId,
  externalId,
}: SourceReference): string => `${sourceId}:${externalId}`;
