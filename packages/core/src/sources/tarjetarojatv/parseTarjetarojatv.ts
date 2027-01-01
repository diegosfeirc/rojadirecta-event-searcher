import { z } from "zod";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import { readJson } from "../../scraping/readJson.ts";
import { ScheduleBuilder } from "../../scraping/ScheduleBuilder.ts";
import { readSourceTime } from "../../scraping/sourceDates.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { mapSport } from "../../scraping/sourceSport.ts";
import { splitLeague } from "../../scraping/sourceTitles.ts";

export const TARJETAROJATV_SOURCE_ID = "tarjetarojatv";

/** The file that the `app.js` of the site reads, next to the page. */
export const SCHEDULE_FILE = "agendarojatx.json";

const matchSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  attributes: z.object({
    /** Without it, or when it is blank, the other id is used. */
    match_id: z.string().trim().min(1).optional().catch(undefined),
    /** Like `USA NBA:  Atlanta Hawks vs Milwaukee Bucks`. */
    diary_description: z.string(),
    home_team: z.string().trim().catch(""),
    away_team: z.string().trim().catch(""),
    /** UTC, like `2026-12-31 19:00:00`: the site adds the `Z` itself. */
    watch_time: z.string().trim(),
    embeds: z.object({
      data: z.array(
        z
          .object({
            idioma: z.string().optional().catch(undefined),
            attributes: z.object({ embed_iframe: z.string().optional() }),
          })
          .catch({ attributes: {} }), // a link that cannot be read is left out
      ),
    }),
  }),
});

/** The matches are checked one by one, so that an invalid one does not hide the others. */
const payloadSchema = z.object({ data: z.array(z.unknown()) });

/** Parses the schedule file of `tarjetarojatv.bid`. Returns `undefined` for a web page. */
export const parseTarjetarojatv = (
  response: PageResponse,
): ParsedSchedule | undefined => {
  const json = readJson(response);
  if (json === undefined) return undefined;
  const payload = payloadSchema.parse(json);
  const builder = new ScheduleBuilder({
    sourceId: TARJETAROJATV_SOURCE_ID,
    baseUrl: response.url,
  });

  for (const candidate of payload.data) {
    const { data: match } = matchSchema.safeParse(candidate);
    if (!match) {
      builder.addUnreadable();
      continue;
    }
    const {
      match_id,
      diary_description,
      home_team,
      away_team,
      watch_time,
      embeds,
    } = match.attributes;
    const links = embeds.data.map(({ idioma, attributes }) => ({
      url: attributes.embed_iframe,
      language: idioma,
    }));
    // One broken link is left out, but if all of them are, the file changed.
    if (links.length > 0 && links.every(({ url }) => url === undefined)) {
      builder.addUnreadable();
      continue;
    }
    const { league, title } = splitLeague(diary_description);
    const teams: [string, string] | undefined =
      home_team && away_team ? [home_team, away_team] : undefined;

    builder.add({
      externalId: match_id ?? match.id,
      title: teams?.join(" - ") ?? title,
      teams,
      // Football is the main sport of the site, and the only one it does not name.
      sport: mapSport([league], "football"),
      league,
      startsAt: readSourceTime(watch_time.replace(" ", "T"), "UTC"),
      links,
    });
  }
  // Seen on 2027-01-01: between one day and the next, the file has no matches.
  return builder.build({ canBeEmpty: payload.data.length === 0 });
};
