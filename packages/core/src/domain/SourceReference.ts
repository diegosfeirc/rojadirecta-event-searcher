import { z } from "zod";
import { textSchema } from "./text.ts";

/** Lowercase letters, digits and hyphens only, so it never contains the `:` of an event id. */
export const sourceIdSchema = z.string().regex(/^[a-z0-9-]+$/);

/**
 * The database keeps the references in an index, whose entries hold 2,704 bytes
 * at most. A character takes up to 3 for each unit of `length`, so this leaves
 * room to spare.
 */
const MAX_EXTERNAL_ID_LENGTH = 600;

/** Where one source lists an event, in the source's own terms. */
export const sourceReferenceSchema = z.object({
  sourceId: sourceIdSchema,
  externalId: textSchema.max(MAX_EXTERNAL_ID_LENGTH),
});

export type SourceReference = z.infer<typeof sourceReferenceSchema>;
