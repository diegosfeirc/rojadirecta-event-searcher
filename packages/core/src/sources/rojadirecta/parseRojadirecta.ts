import { load, type CheerioAPI } from "cheerio";
import { z } from "zod";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { readJson } from "../../scraping/readJson.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import { resolveHttpUrl } from "../../scraping/resolveHttpUrl.ts";
import { readSourceTime } from "../../scraping/sourceDates.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { splitTeams } from "../../scraping/sourceTitles.ts";

export const ROJADIRECTA_SOURCE_ID = "rojadirecta";
/** The zone of the classic pages, whose `startDate` has no offset. */
const SCHEMA_TIME_ZONE = "Europe/Madrid";
/**
 * The `flyembed` feed is 5 hours ahead of UTC, although the script of the site
 * reads it as UTC and so shows every match 5 hours late. The site does not say
 * its zone: this one was inferred on 2026-12-31, when 22 of 22 events were 5
 * hours after their start in ESPN, whose ids the feed uses.
 *
 * 5 hours is also what New York is behind UTC in winter. If the feed adds that
 * offset by mistake, it will be 4 hours ahead when daylight saving time starts
 * there, on 2027-03-14. Compare it with ESPN again on that day.
 */
const FLYEMBED_TIME_ZONE = "Asia/Karachi";

const SCHEMA_EVENT_SELECTOR = '[itemtype="http://schema.org/SportsEvent"]';

/** A blank field is the same as a missing one, and a wrong one does not drop the match. */
const optionalText = z.string().trim().min(1).optional().catch(undefined);

const flyembedMatchSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  league: optionalText,
  teamOne: z.string().trim().min(1),
  teamTwo: z.string().trim().min(1),
  date: optionalText,
  time: optionalText,
  iframeUrl: optionalText,
  iframe1: optionalText,
  streams: z
    .array(
      z
        .object({
          link: optionalText,
          url: optionalText,
          language: optionalText,
        })
        .catch({}), // a link that cannot be read is left out
    )
    .catch([]),
});

/** The matches are checked one by one, so that an invalid one does not hide the others. */
const flyembedPayloadSchema = z.object({ matches: z.array(z.unknown()) });

/** Extracts the `js/app.js` script URL referenced by an `lrojadirecta.com` HTML shell. */
export const findAppScriptUrl = (
  response: PageResponse,
): string | undefined => {
  const $ = load(decodeHtml(response.body));
  const src = $('script[src*="app.js"]').first().attr("src");
  return resolveHttpUrl(src, response.url);
};

/** Extracts the `PRIMARY_API_URL` endpoint from `lrojadirecta.com`'s `js/app.js`. */
export const findFlyembedApiUrl = (scriptText: string): string | undefined => {
  const match = /PRIMARY_API_URL\s*=\s*['"](https?:\/\/[^'"]+)['"]/.exec(
    scriptText,
  );
  return match?.[1];
};

/**
 * Parses a Rojadirecta response in any of its supported layouts:
 * 1. `flyembed` JSON API (`{ matches: [...] }`) used by `lrojadirecta.com`.
 * 2. `schema.org/SportsEvent` HTML (classic markup with mixed UTF-8/Latin-1).
 * Returns `undefined` when the HTML looks like an unhydrated shell.
 */
export const parseRojadirecta = (
  response: PageResponse,
): ParsedSchedule | undefined => {
  const json = readJson(response);
  if (json !== undefined) return parseFlyembedJson(json, response.url);
  const $ = load(decodeHtml(response.body));
  return $(SCHEMA_EVENT_SELECTOR).length > 0
    ? parseSchemaOrgEvents($, response.url)
    : undefined;
};

const parseFlyembedJson = (json: unknown, baseUrl: string): ParsedSchedule => {
  const payload = flyembedPayloadSchema.parse(json);
  const builder = new ScheduleBuilder({
    sourceId: ROJADIRECTA_SOURCE_ID,
    baseUrl,
  });

  for (const candidate of payload.matches) {
    const { data: match } = flyembedMatchSchema.safeParse(candidate);
    if (!match) {
      builder.addUnreadable();
      continue;
    }
    builder.add({
      externalId: match.id,
      title: `${match.teamOne} - ${match.teamTwo}`,
      teams: [match.teamOne, match.teamTwo],
      // The feed names the league, but never the sport of the football ones.
      sport: mapSport([match.league], "football"),
      league: match.league,
      startsAt: readFlyembedStart(match),
      links: [
        { url: match.iframeUrl },
        { url: match.iframe1 },
        ...match.streams.map(({ link, url, language }) => ({
          url: link ?? url,
          language,
        })),
      ],
    });
  }

  return builder.build();
};

const readFlyembedStart = ({
  date,
  time,
}: z.infer<typeof flyembedMatchSchema>): Date | undefined => {
  if (!date || !time) return undefined;
  return readSourceTime(`${date}T${time.slice(0, 5)}`, FLYEMBED_TIME_ZONE);
};

const parseSchemaOrgEvents = (
  $: CheerioAPI,
  baseUrl: string,
): ParsedSchedule => {
  const builder = new ScheduleBuilder({
    sourceId: ROJADIRECTA_SOURCE_ID,
    baseUrl,
    timeZone: SCHEMA_TIME_ZONE,
  });

  $(SCHEMA_EVENT_SELECTOR).each((_, el) => {
    const row = $(el);
    const title = row.find('[itemprop="name"]').first().text().trim();
    const startRaw = row
      .find('meta[itemprop="startDate"]')
      .first()
      .attr("content")
      ?.trim();
    const menuTitle = row.find(".menutitle").first();
    const sportEs = menuTitle.find("span.es").first().text().trim();
    const sportEn = menuTitle.find("span.en").first().text().trim();
    // Keep the site's exact league string (e.g. "Spain Primera Division") so
    // the aggregator normalizes it without a conflicting leagueCountry.
    const league = /\(([^)]+)\)\s*:/.exec(menuTitle.text())?.[1];

    builder.add({
      title,
      teams: splitTeams(title),
      sport: mapSport([sportEn, sportEs, league]),
      league,
      startsAt: readSourceTime(startRaw ?? "", SCHEMA_TIME_ZONE),
      links: row
        .find("table.taboastreams tr")
        .toArray()
        .map((tr) => ({
          url: $(tr)
            .find('a[rel="nofollow"][target="_blank"]')
            .first()
            .attr("href"),
          // Columns: P2P | Name | Lang | Type | Kbps | Play.
          // Kbps is ignored because the site reports 1000 for every link (SCRUM-18).
          language: $(tr).find("td").eq(2).text(),
        })),
    });
  });

  return builder.build();
};
