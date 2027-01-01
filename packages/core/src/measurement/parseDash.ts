import type { ManifestVariant, Segment } from "./parseManifest.ts";
import { MAX_URL_LENGTH, resolveUrl } from "./resolveUrl.ts";
import { toCount } from "./toCount.ts";
import {
  attributeOf,
  childrenOf,
  integerOf,
  parseXml,
  secondsOf,
  textOf,
  type XmlElement,
} from "./xmlElement.ts";

/** Equal segments in a row. Their count may be huge, so they are never listed. */
interface Run {
  number: bigint;
  time: bigint;
  duration: bigint;
  count: bigint;
}

/** Players start a few segments behind the newest, so these are enough. */
const SEGMENTS = 3;
// Far more than a stream has: they only bound the work that a site can ask for.
const MAX_VARIANTS = 50;
const MAX_TIMELINE_ENTRIES = 20_000;
const MAX_ID_LENGTH = 500;
const MAX_PADDING = 20;

const VIDEO_CODEC = /^(?:avc|hvc|hev|dvh|vp0?[89]|av01|mp4v)/i;

/**
 * Reads the video of an MPD: its variants and, when it is live, the last
 * segments of each. It never lists the others, because a few bytes of a site
 * can announce so many that the process would run out of memory.
 * @returns undefined when the text is not an MPD
 * @throws Error when it is not XML
 */
export const parseDash = (
  text: string,
  url: string,
): ManifestVariant[] | undefined => {
  const [mpd] = childrenOf(parseXml(text), "MPD");
  const current = mpd && currentPeriod(mpd);
  if (!current) return undefined;
  const { period, elapsed } = current;
  const live = attributeOf(mpd, "type") === "dynamic";

  return childrenOf(period, "AdaptationSet")
    .flatMap((set) =>
      childrenOf(set, "Representation").map((item) => ({ set, item })),
    )
    .filter(({ set, item }) => isVideo([item, set]))
    .slice(0, MAX_VARIANTS)
    .map(({ set, item }) => ({
      id: attributeOf(item, "id"),
      height: toCount(attributeOf([item, set], "height")),
      bandwidth: toCount(attributeOf(item, "bandwidth")),
      playlistUrl: url,
      playlist: {
        ended: !live,
        segments: live
          ? lastSegments([item, set, period, mpd], elapsed, url)
          : [],
      },
    }));
};

/** @param levels the representation and its set */
const isVideo = (levels: XmlElement[]): boolean => {
  const kind = attributeOf(levels, "contentType");
  if (kind !== undefined) return kind === "video";
  const type = attributeOf(levels, "mimeType");
  if (type !== undefined) return type.startsWith("video/");
  const codecs = attributeOf(levels, "codecs");
  return codecs === undefined
    ? attributeOf(levels, "height") !== undefined
    : VIDEO_CODEC.test(codecs);
};

/**
 * The last period that already started: an MPD can announce the next ones. Its
 * `elapsed` seconds are NaN when the MPD does not say well when it began.
 */
const currentPeriod = (
  mpd: XmlElement,
): { period: XmlElement; elapsed: number } | undefined => {
  const date = attributeOf(mpd, "availabilityStartTime") ?? "";
  const hasZone = /(?:Z|[+-]\d\d:?\d\d)$/.test(date);
  const startedAt = Date.parse(hasZone ? date : `${date}Z`);
  const onAir = (Date.now() - startedAt) / 1000;

  let current: { period: XmlElement; elapsed: number } | undefined;
  let end = 0;
  for (const period of childrenOf(mpd, "Period")) {
    const start = secondsOf(period, "start") ?? end;
    if (current && start > onAir) break;
    current = { period, elapsed: onAir - start };
    end = start + (secondsOf(period, "duration") ?? 0);
  }
  return current;
};

/** @param levels from the representation up to the MPD: the first ones win */
const lastSegments = (
  levels: XmlElement[],
  elapsed: number,
  url: string,
): Segment[] => {
  const base = levels.reduceRight(
    (above, level) =>
      resolveUrl(textOf(childrenOf(level, "BaseURL")[0]), above) ?? above,
    url,
  );
  // Looked up and not merged: a site can write a level with 200,000 attributes,
  // which would be copied for each variant.
  const inherit = (name: string): XmlElement[] =>
    levels.flatMap((level) => childrenOf(level, name).slice(0, 1));
  const list = childrenOf(inherit("SegmentList"), "SegmentURL");
  let urls = list.map((entry) => attributeOf(entry, "media")).slice(-SEGMENTS);
  if (list.length === 0) {
    try {
      urls = fillTemplate(inherit("SegmentTemplate"), levels[0] ?? {}, elapsed);
    } catch {
      return []; // a number in it makes no sense
    }
  }
  return urls.flatMap((uri) => {
    const resolved = resolveUrl(uri, base);
    return resolved === undefined ? [] : [{ url: resolved }];
  });
};

/** The URLs of the last segments, with `$Number$` and the others replaced. */
const fillTemplate = (
  template: XmlElement[],
  item: XmlElement,
  elapsed: number,
): string[] => {
  const media = attributeOf(template, "media") ?? "";
  const id = attributeOf(item, "id") ?? "";
  if (media.length > MAX_URL_LENGTH || id.length > MAX_ID_LENGTH) return [];

  return lastOf(runsOf(template, elapsed)).map(({ number, time }) => {
    const values: Record<string, string | undefined> = {
      RepresentationID: id,
      Bandwidth: toCount(attributeOf(item, "bandwidth"))?.toString(),
      Number: String(number),
      Time: String(time),
    };
    return media.replace(
      /\$(?:([A-Za-z]+)(?:%0(\d+)d)?)?\$/g,
      (match, name?: string, width = "1") =>
        name === undefined
          ? "$"
          : (values[name]?.padStart(
              Math.min(Number(width), MAX_PADDING),
              "0",
            ) ?? match),
    );
  });
};

/** @throws Error when a number is written wrong */
const runsOf = (template: XmlElement[], elapsed: number): Run[] => {
  const first = integerOf(template, "startNumber", 1n);
  const offset = integerOf(template, "presentationTimeOffset", 0n);
  const timescale = Number(integerOf(template, "timescale", 1n));
  // BigInt throws on a start that is unknown.
  const now = () => BigInt(Math.floor(elapsed * timescale));
  const [timeline] = childrenOf(template, "SegmentTimeline");

  if (!timeline) {
    const duration = positive(integerOf(template, "duration", 0n));
    // A segment can be asked for once it is complete.
    const complete = now() / duration;
    const end = integerOf(template, "endNumber", first + complete - 1n);
    const count = smallest(complete, end - first + 1n);
    return [{ number: first, time: offset, duration, count }];
  }

  const entries = childrenOf(timeline, "S");
  if (entries.length > MAX_TIMELINE_ENTRIES) return [];
  let number = first;
  let time = 0n;
  return entries.map((entry, index) => {
    const duration = positive(integerOf(entry, "d", 0n));
    time = integerOf(entry, "t", time);
    let count = integerOf(entry, "r", 0n) + 1n;
    if (count <= 0n) {
      // A negative `r` repeats until the next entry, or until now.
      const next = entries[index + 1];
      const until = next ? integerOf(next, "t", time) : now() + offset;
      count = (until - time) / duration;
    }
    const run = { number, time, duration, count };
    if (count > 0n) {
      number += count;
      time += count * duration;
    }
    return run;
  });
};

const lastOf = (runs: Run[]): { number: bigint; time: bigint }[] => {
  const last = [];
  for (const { number, time, duration, count } of [...runs].reverse()) {
    for (let index = count - 1n; index >= 0n; index -= 1n) {
      last.unshift({ number: number + index, time: time + index * duration });
      if (last.length === SEGMENTS) return last;
    }
  }
  return last;
};

const positive = (value: bigint): bigint => {
  if (value <= 0n) throw new Error("a duration is not positive");
  return value;
};

const smallest = (a: bigint, b: bigint): bigint => (a < b ? a : b);
