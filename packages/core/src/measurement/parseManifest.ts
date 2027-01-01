import { parseDash } from "./parseDash.ts";
import { parseHls } from "./parseHls.ts";

export interface Segment {
  url: string;
  /** Set when the segment is only a part of the file at `url`. */
  range?: { offset: number; length: number };
}

/** The segments of a single quality. */
export interface MediaPlaylist {
  /** Whether no more segments will come: an ad or a recording, not a live stream. */
  ended: boolean;
  /** The last ones, from the oldest to the newest. */
  segments: Segment[];
}

export interface ManifestVariant {
  /** Tells the variants of an MPD apart, because they share their `playlistUrl`. */
  id?: string;
  height?: number;
  bandwidth?: number;
  /** Where to load its playlist, or to load it again. */
  playlistUrl: string;
  /** Absent in an HLS master, which only gives the URL. */
  playlist?: MediaPlaylist;
}

export interface Manifest {
  /** `media` is an HLS playlist without a master, so it declares no quality. */
  kind: "master" | "media";
  /** Only the ones with video. A `media` manifest has one: itself. */
  variants: ManifestVariant[];
  /** Every other HLS playlist that a master names, audio and subtitles included. */
  playlistUrls: string[];
}

/** What is bigger is not read: it would block the process for seconds. */
export const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;

/**
 * Reads an HLS or DASH manifest. It is recognized by its text, because some
 * sites serve it as `text/plain` or without an extension.
 * @param url base of the relative URLs in the manifest
 * @returns undefined when the text is not a manifest, or is a broken one
 */
export const parseManifest = (
  text: string,
  url: string,
): Manifest | undefined => {
  try {
    if (/^\s*#EXTM3U/.test(text)) return parseHls(text, url);
    if (/<MPD[\s>]/.test(text)) return readDash(text, url);
  } catch {
    // The parsers throw on what they cannot read.
  }
  return undefined;
};

const readDash = (text: string, url: string): Manifest | undefined => {
  const variants = parseDash(text, url)?.map((variant) => ({
    ...variant,
    height: positive(variant.height),
    bandwidth: positive(variant.bandwidth),
  }));
  return variants && { kind: "master", variants, playlistUrls: [] };
};

/** The parsers give NaN or 0 for what a manifest leaves out or writes wrong. */
const positive = (value: number | undefined): number | undefined =>
  Number.isSafeInteger(value) && Number(value) > 0 ? value : undefined;
