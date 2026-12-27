import { z } from "zod";

/** Lowercase letters, digits and hyphens only, so it never contains the `:` of an event id. */
export const sourceIdSchema = z.string().regex(/^[a-z0-9-]+$/);

/** Where one source lists an event, in the source's own terms. */
export const sourceReferenceSchema = z.object({
  sourceId: sourceIdSchema,
  externalId: z.string().trim().min(1),
});

export type SourceReference = z.infer<typeof sourceReferenceSchema>;
