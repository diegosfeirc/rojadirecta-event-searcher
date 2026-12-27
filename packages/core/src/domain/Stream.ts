import { z } from "zod";
import { sourceIdSchema } from "./SourceReference.ts";

/**
 * `iframe` is a web page with an embedded player; `m3u8` and `mpd` are the
 * playlists of HLS and DASH.
 */
export const streamTypeSchema = z.enum(["iframe", "m3u8", "mpd"]);

export type StreamType = z.infer<typeof streamTypeSchema>;

/** ISO 639-1. Only the format is checked: translating the codes of a site is the adapter's job. */
export const languageSchema = z.string().regex(/^[a-z]{2}$/);

/** One link where an event can be watched. */
export const streamSchema = z.object({
  /** Only http and https, because it ends up in a link of the web. Normalized so equivalent URLs are equal. */
  url: z.url({ protocol: /^https?$/, normalize: true }),
  sourceId: sourceIdSchema,
  type: streamTypeSchema,
  language: languageSchema.optional(),
  /** Height of the video in pixels. */
  quality: z.int().positive().optional(),
  /** Milliseconds from opening the stream until its first video segment arrives. */
  latencyMs: z.number().nonnegative().optional(),
  /**
   * Ads and popups seen when opening this stream. Not blocked requests: one ad
   * can trigger dozens of them, so a count of requests would punish the stream.
   */
  adCount: z.int().nonnegative().optional(),
  /** Set by the ranking, never by a source. */
  score: z.number().optional(),
});

export type Stream = z.infer<typeof streamSchema>;
