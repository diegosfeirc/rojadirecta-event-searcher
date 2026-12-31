import { Parser } from "m3u8-parser";
import { parse as parseMpd } from "mpd-parser";

export interface Segment {
  url: string;
  /** Set when the segment is only a part of the file at `url`. */
  range?: { offset: number; length: number };
}

/** The segments of a single quality. */
export interface MediaPlaylist {
  /** Whether no more segments will come: an ad or a recording, not a live stream. */
  ended: boolean;
  /** From the oldest to the newest. */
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

/** Enough to choose a segment from. See `limitWindow`. */
const DASH_WINDOW = "PT1M";

const AUDIO_CODEC = /^(?:mp4a|ac-3|ec-3|ac-4|opus|vorbis|flac)/i;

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
    if (/<MPD[\s>]/.test(text)) return parseDash(text, url);
  } catch {
    // The parsers throw on what they cannot read.
  }
  return undefined;
};

const parseHls = (text: string, url: string): Manifest => {
  const parser = new Parser();
  parser.push(text);
  parser.end();
  const { playlists, segments, mediaGroups, endList } = parser.manifest;

  if (!playlists?.length) {
    const playlist: MediaPlaylist = {
      ended: endList === true,
      segments: segments.flatMap(({ uri, byterange }) =>
        toSegment(resolveUrl(uri, url), byterange),
      ),
    };
    return {
      kind: "media",
      variants: [{ playlistUrl: url, playlist }],
      playlistUrls: [],
    };
  }

  const trackUrls = Object.values(mediaGroups ?? {})
    .flatMap((groups) => Object.values(groups))
    .flatMap((tracks) => Object.values(tracks))
    .flatMap(({ uri }) => resolveUrl(uri, url) ?? []);
  const entries = playlists.flatMap(({ uri, attributes }) => {
    const playlistUrl = resolveUrl(uri, url);
    return playlistUrl === undefined ? [] : [{ playlistUrl, attributes }];
  });
  return {
    kind: "master",
    variants: entries
      .filter(
        ({ playlistUrl, attributes }) =>
          !trackUrls.includes(playlistUrl) &&
          (attributes.RESOLUTION !== undefined ||
            !hasOnlyAudio(attributes.CODECS)),
      )
      .map(({ playlistUrl, attributes }) => ({
        playlistUrl,
        height: positive(attributes.RESOLUTION?.height),
        bandwidth: positive(attributes.BANDWIDTH),
      })),
    playlistUrls: [
      ...entries.map(({ playlistUrl }) => playlistUrl),
      ...trackUrls,
    ],
  };
};

const parseDash = (text: string, url: string): Manifest => {
  const { playlists = [] } = parseMpd(limitWindow(text), { manifestUri: url });
  return {
    kind: "master",
    // Only the video ones: the parser leaves audio and subtitles out of this list.
    variants: playlists.map(({ attributes, endList, segments = [] }) => ({
      id: attributes.NAME,
      height: positive(attributes.RESOLUTION?.height),
      bandwidth: positive(attributes.BANDWIDTH),
      playlistUrl: url,
      playlist: {
        ended: endList,
        segments: segments.flatMap(({ resolvedUri, byterange }) =>
          toSegment(resolveUrl(resolvedUri, url), byterange),
        ),
      },
    })),
    playlistUrls: [],
  };
};

/**
 * Makes a live MPD offer only its last minute. The parser lists every segment
 * since the start of the stream, and one that says it began in 1970 without a
 * window, which is valid, would exhaust the memory of the process.
 */
const limitWindow = (text: string): string =>
  text.replace(/<MPD\s[^>]*>/, (tag) =>
    /\stype\s*=\s*["']dynamic["']/.test(tag)
      ? tag
          .replace(/\stimeShiftBufferDepth\s*=\s*(?:"[^"]*"|'[^']*')/, "")
          .replace("<MPD", `<MPD timeShiftBufferDepth="${DASH_WINDOW}"`)
      : tag,
  );

const hasOnlyAudio = (codecs: string | undefined): boolean =>
  codecs?.split(",").every((codec) => AUDIO_CODEC.test(codec.trim())) ?? false;

/** A list, so that a segment without a valid URL is left out. */
const toSegment = (
  url: string | undefined,
  range: Segment["range"],
): Segment[] => {
  if (url === undefined) return [];
  return [
    range
      ? { url, range: { offset: range.offset, length: range.length } }
      : { url },
  ];
};

const resolveUrl = (
  uri: string | undefined,
  base: string,
): string | undefined => {
  if (!uri) return undefined;
  const url = URL.parse(uri, base);
  return url !== null && ["http:", "https:"].includes(url.protocol)
    ? url.href
    : undefined;
};

/** The parsers give NaN or 0 for what a manifest leaves out or writes wrong. */
const positive = (value: number | undefined): number | undefined =>
  value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : undefined;
