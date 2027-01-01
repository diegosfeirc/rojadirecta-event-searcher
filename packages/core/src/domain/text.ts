import { z } from "zod";

/**
 * Some text that a site wrote, without the spaces around it. A NUL character is
 * never part of a name, and Postgres refuses any text that holds one.
 */
export const textSchema = z
  .string()
  .trim()
  .min(1)
  .refine((text) => !text.includes("\0"), "must not hold a NUL character");
