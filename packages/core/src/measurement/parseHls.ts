import type { Manifest, Segment } from "./parseManifest.ts";
import { resolveUrl } from "./resolveUrl.ts";
import { toCount } from "./toCount.ts";

/** Players start a few segments behind the newest, so these are enough. */
const SEGMENTS = 3;
// Far more than a stream has. What goes past them is not read.
const MAX_PLAYLISTS = 1_000;
const MAX_LINE_LENGTH = 10_000;

const AUDIO_CODEC = /^(?:mp4a|ac-3|ec-3|ac-4|opus|vorbis|flac)/i;

type Attributes = Map<string, string>;

/**
 * Reads what measuring a stream needs from an HLS playlist: the variants of a
 * master, or the last segments of a media one. Its time only grows with the
 * length of the text, because any site can write it.
 */
export const parseHls = (text: string, url: string): Manifest => {
  const streams: { playlistUrl: string; stream: Attributes }[] = [];
  const trackUrls = new Set<string>();
  let segments: { uri: string; range?: Segment["range"] }[] = [];
  let isMaster = false;
  let ended = false;
  // What the tags say about the address that comes after them.
  let stream: Attributes | undefined;
  let byteRange: string | undefined;

  for (const line of linesOf(text)) {
    const [tag, value] = splitAt(line, line.indexOf(":"));
    if (tag === "#EXT-X-STREAM-INF") {
      isMaster = true;
      stream = attributesOf(value);
    } else if (tag === "#EXT-X-MEDIA" && trackUrls.size < MAX_PLAYLISTS) {
      const trackUrl = resolveUrl(attributesOf(value).get("URI"), url);
      if (trackUrl !== undefined) trackUrls.add(trackUrl);
    } else if (tag === "#EXT-X-BYTERANGE") {
      byteRange = value;
    } else if (tag === "#EXT-X-ENDLIST") {
      ended = true;
    } else if (!line.startsWith("#")) {
      if (stream && streams.length < MAX_PLAYLISTS) {
        const playlistUrl = resolveUrl(line, url);
        if (playlistUrl !== undefined) streams.push({ playlistUrl, stream });
      } else if (!isMaster) {
        const range = rangeOf(byteRange, line, segments.at(-1));
        segments = [...segments, { uri: line, range }].slice(-SEGMENTS);
      }
      stream = undefined;
      byteRange = undefined;
    }
  }

  if (!isMaster) {
    const playlist = {
      ended,
      segments: segments.flatMap(({ uri, range }) => {
        const segmentUrl = resolveUrl(uri, url);
        if (segmentUrl === undefined) return [];
        return [range ? { url: segmentUrl, range } : { url: segmentUrl }];
      }),
    };
    const variants = [{ playlistUrl: url, playlist }];
    return { kind: "media", variants, playlistUrls: [] };
  }
  return {
    kind: "master",
    variants: streams
      .filter((entry) => !trackUrls.has(entry.playlistUrl))
      .filter((entry) => hasVideo(entry.stream))
      .map(({ playlistUrl, stream: attributes }) => ({
        playlistUrl,
        height: toCount(attributes.get("RESOLUTION")?.split(/x/i)[1]),
        bandwidth: toCount(attributes.get("BANDWIDTH")),
      })),
    playlistUrls: [...streams.map((entry) => entry.playlistUrl), ...trackUrls],
  };
};

/** The lines with something in them, without the spaces around. */
function* linesOf(text: string): Generator<string> {
  let start = 0;
  while (start < text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    const line = text
      .slice(start, Math.min(end, start + MAX_LINE_LENGTH))
      .trim();
    if (line !== "") yield line;
    start = end + 1;
  }
}

/** What is before and after the character at `index`. */
const splitAt = (text: string, index: number): [string, string] =>
  index < 0 ? [text, ""] : [text.slice(0, index), text.slice(index + 1)];

/** Reads a list like `BANDWIDTH=1,CODECS="a,b"`. It never goes back. */
const attributesOf = (list: string): Attributes => {
  const attributes: Attributes = new Map();
  let start = 0;
  for (let equals; (equals = list.indexOf("=", start)) >= 0;) {
    // A name without a value may come before this one.
    const name = list.slice(start, equals).split(",").at(-1) ?? "";
    const quote = list[equals + 1] === '"' ? '"' : "";
    const from = equals + 1 + quote.length;
    const close = list.indexOf(quote || ",", from);
    const end = close < 0 ? list.length : close;
    attributes.set(name.trim(), list.slice(from, end).trim());
    start = end + 1;
  }
  return attributes;
};

const hasVideo = (stream: Attributes): boolean =>
  stream.has("RESOLUTION") ||
  !stream
    .get("CODECS")
    ?.split(",")
    .every((codec) => AUDIO_CODEC.test(codec.trim()));

/** Reads `length@offset`. Without the offset, it continues the range before. */
const rangeOf = (
  text = "",
  uri: string,
  before?: { uri: string; range?: Segment["range"] },
): Segment["range"] => {
  const [length, offset] = text.split("@").map((part) => part.trim());
  const count = toCount(length);
  if (count === undefined) return undefined;
  const previous = before?.uri === uri ? before.range : undefined;
  const next = previous ? previous.offset + previous.length : 0;
  return {
    offset: offset === undefined ? next : (toCount(offset) ?? 0),
    length: count,
  };
};
