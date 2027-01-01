import { z } from "zod";
import type { Sport } from "../../domain/SportsEvent.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { readJson } from "../../scraping/readJson.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { splitTeams } from "../../scraping/sourceTitles.ts";

export const STREAM2WATCH_SOURCE_ID = "stream2watch";

/** A blank field is the same as a missing one, and a wrong one does not drop the event. */
const optionalText = z.string().trim().min(1).optional().catch(undefined);

const ppvSubstreamSchema = z
  .object({ iframe: optionalText, locale: optionalText })
  .catch({}); // a feed that cannot be read is left out

const ppvFlagSchema = z.union([z.boolean(), z.number()]);

const ppvStreamItemSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string().trim().min(1),
  tag: z.string().trim().catch(""),
  starts_at: z.number(),
  always_live: ppvFlagSchema.optional().catch(undefined),
  locale: optionalText,
  category_name: z.string().trim(),
  iframe: optionalText,
  substreams: z.array(ppvSubstreamSchema).catch([]),
});

type PpvStreamItem = z.infer<typeof ppvStreamItemSchema>;

/** Strict, because the API answers `success: false` when it fails. The items are checked one by one. */
const ppvPayloadSchema = z.object({
  success: z.literal(true),
  streams: z.array(
    z.object({
      always_live: ppvFlagSchema.optional(),
      streams: z.array(z.unknown()),
    }),
  ),
});

/**
 * The categories in the code of the site that the model has. The others, like
 * `Australian Football`, `Darts` or `Wrestling`, are `other`.
 */
const SPORT_BY_CATEGORY: ReadonlyMap<string, Sport> = new Map([
  ["football", "football"],
  ["soccer", "football"],
  ["american football", "american-football"],
  ["basketball", "basketball"],
  ["ice hockey", "ice-hockey"],
  ["hockey", "ice-hockey"],
  ["baseball", "baseball"],
  ["tennis", "tennis"],
  ["cricket", "cricket"],
  ["rugby", "rugby"],
  ["motorsports", "motorsport"],
  ["motor sports", "motorsport"],
]);

const COMBAT_CATEGORIES = new Set(["combat sports", "fight"]);

/** The sports where the visitor goes first: `Baltimore Ravens at Cincinnati Bengals`. In the others `at` is a place. */
const SPORTS_WITH_AT = new Set<Sport>([
  "american-football",
  "baseball",
  "basketball",
  "ice-hockey",
]);

/** Extracts the `api.ppv.st` base URL referenced in the HTML of `stream2watch.sbs`. */
export const findPpvApiUrl = (response: PageResponse): string | undefined => {
  const html = decodeHtml(response.body);
  const match = /https:\/\/api\.ppv\.[a-z]+/i.exec(html);
  return match ? `${match[0]}/api/streams` : undefined;
};

/** Parses the JSON of `api.ppv.st/api/streams`. Returns `undefined` for a web page. */
export const parseStream2watch = (
  response: PageResponse,
): ParsedSchedule | undefined => {
  const json = readJson(response);
  if (json === undefined) return undefined;
  const payload = ppvPayloadSchema.parse(json);
  const builder = new ScheduleBuilder({
    sourceId: STREAM2WATCH_SOURCE_ID,
    baseUrl: response.url,
  });

  const candidates = payload.streams.flatMap(({ always_live, streams }) =>
    streams.map((candidate) => ({ candidate, isChannel: always_live })),
  );
  for (const { candidate, isChannel } of candidates) {
    const { data: item } = ppvStreamItemSchema.safeParse(candidate);
    if (!item) {
      builder.addUnreadable();
    } else if (isChannel || item.always_live) {
      builder.ignore(); // a channel, not an event: its start means nothing
    } else {
      const sport = readSport(item);
      builder.add({
        externalId: item.id,
        title: item.name,
        sport,
        teams: readTeams(item, sport),
        league: item.tag,
        startsAt: new Date(item.starts_at * 1000),
        links: [item, ...item.substreams].map(
          ({ iframe, locale = item.locale }) => ({
            url: iframe,
            language: locale,
            // The other feeds only say "HD", which is not a height.
            quality: iframe?.endsWith("_540p") ? 540 : undefined,
          }),
        ),
      });
    }
  }
  return builder.build();
};

const readSport = ({ category_name, tag }: PpvStreamItem): Sport => {
  const category = category_name.toLowerCase();
  if (!COMBAT_CATEGORIES.has(category)) {
    return SPORT_BY_CATEGORY.get(category) ?? "other";
  }
  if (/\b(?:ufc|mma)\b/i.test(tag)) return "mma";
  return /\bboxing\b/i.test(tag) ? "boxing" : "other";
};

const readTeams = (
  { name, category_name }: PpvStreamItem,
  sport: Sport,
): [string, string] | undefined => {
  const separator = SPORTS_WITH_AT.has(sport)
    ? /\s+(?:vs?\.?|at|@)\s+/i
    : /\s+vs?\.?\s+/i;
  // `UFC 325: Silva vs. Jones`
  const isFight = COMBAT_CATEGORIES.has(category_name.toLowerCase());
  return splitTeams(isFight ? name.replace(/^[^:]+:\s*/, "") : name, separator);
};
