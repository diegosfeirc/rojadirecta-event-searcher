import { SourceUnavailableError } from "../../errors.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import {
  findPpvApiUrl,
  parseStream2watch,
  STREAM2WATCH_SOURCE_ID,
} from "./parseStream2watch.ts";

/**
 * `SourceProvider` adapter for `stream2watch.sbs`. Its page has no events: the
 * browser asks the PPV API for them. A configured URL can be that API, which
 * takes one request, or the page, which leads to the API if it moves.
 */
export class Stream2watchProvider extends ScheduleProvider {
  readonly id = STREAM2WATCH_SOURCE_ID;
  protected readonly name = "Stream2Watch";

  protected async readSchedule(
    response: PageResponse,
    { fetchNext }: ReadContext,
  ): Promise<ParsedSchedule> {
    const direct = parseStream2watch(response);
    if (direct) return direct;

    const apiUrl = findPpvApiUrl(response);
    if (!apiUrl) {
      throw new SourceUnavailableError(
        response.url,
        "the page has no PPV API URL",
        { sourceName: this.name },
      );
    }
    const parsed = parseStream2watch(await fetchNext(apiUrl));
    if (!parsed) {
      throw new SourceUnavailableError(
        apiUrl,
        "the PPV API did not answer with JSON",
        { sourceName: this.name },
      );
    }
    return parsed;
  }
}
