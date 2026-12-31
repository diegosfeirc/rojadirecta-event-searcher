import { SourceUnavailableError } from "../../errors.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import {
  findAppScriptUrl,
  findFlyembedApiUrl,
  parseRojadirecta,
  ROJADIRECTA_SOURCE_ID,
} from "./parseRojadirecta.ts";

/** `SourceProvider` adapter for Rojadirecta (`lrojadirecta.com` & compatible mirrors). */
export class RojadirectaProvider extends ScheduleProvider {
  readonly id = ROJADIRECTA_SOURCE_ID;
  protected readonly name = "Rojadirecta";

  protected async readSchedule(
    response: PageResponse,
    { fetchNext }: ReadContext,
  ): Promise<ParsedSchedule> {
    const direct = parseRojadirecta(response);
    if (direct) return direct;

    // `lrojadirecta.com` serves an HTML shell whose `js/app.js` points to
    // the `flyembed` JSON API.
    const appScriptUrl = findAppScriptUrl(response);
    if (!appScriptUrl) {
      throw new SourceUnavailableError(
        response.url,
        "the page has neither events nor a schedule API script",
        { sourceName: this.name },
      );
    }
    const script = await fetchNext(appScriptUrl);
    const apiUrl = findFlyembedApiUrl(decodeHtml(script.body));
    if (!apiUrl) {
      throw new SourceUnavailableError(
        appScriptUrl,
        "could not find the schedule API URL in app.js",
        { sourceName: this.name },
      );
    }
    const parsed = parseRojadirecta(await fetchNext(apiUrl));
    if (!parsed) {
      throw new SourceUnavailableError(
        apiUrl,
        "the schedule API returned no events payload",
        { sourceName: this.name },
      );
    }
    return parsed;
  }
}
