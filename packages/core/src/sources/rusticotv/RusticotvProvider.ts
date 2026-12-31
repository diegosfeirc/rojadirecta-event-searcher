import { SourceUnavailableError } from "../../errors.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import {
  findAgendaIframeUrl,
  parseRusticotvAgenda,
  RUSTICOTV_SOURCE_ID,
} from "./parseRusticotv.ts";

/** `SourceProvider` adapter for `rusticotv.st` (`agenda.php` inside an iframe). */
export class RusticotvProvider extends ScheduleProvider {
  readonly id = RUSTICOTV_SOURCE_ID;
  protected readonly name = "RusticoTV";

  protected async readSchedule(
    response: PageResponse,
    { now, fetchNext }: ReadContext,
  ): Promise<ParsedSchedule> {
    const direct = parseRusticotvAgenda(response, now);
    if (direct) return direct;

    const iframeUrl = findAgendaIframeUrl(response);
    if (!iframeUrl) {
      throw new SourceUnavailableError(
        response.url,
        "the page has neither an agenda menu nor an agenda iframe",
        { sourceName: this.name },
      );
    }
    const parsed = parseRusticotvAgenda(await fetchNext(iframeUrl), now);
    if (!parsed) {
      throw new SourceUnavailableError(
        iframeUrl,
        "the agenda frame contains no menu",
        { sourceName: this.name },
      );
    }
    return parsed;
  }
}
