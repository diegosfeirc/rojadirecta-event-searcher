import { SourceUnavailableError } from "../../errors.ts";
import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import {
  parseTarjetarojatv,
  SCHEDULE_FILE,
  TARJETAROJATV_SOURCE_ID,
} from "./parseTarjetarojatv.ts";

/**
 * `SourceProvider` adapter for `tarjetarojatv.bid`. The server sends the page
 * without events: its `app.js` draws them from a JSON file next to it. A
 * configured URL can be the page or that file.
 */
export class TarjetarojatvProvider extends ScheduleProvider {
  readonly id = TARJETAROJATV_SOURCE_ID;
  protected readonly name = "TarjetaRojaTV";

  protected async readSchedule(
    response: PageResponse,
    { fetchNext }: ReadContext,
  ): Promise<ParsedSchedule> {
    const direct = parseTarjetarojatv(response);
    if (direct) return direct;

    const scheduleUrl = new URL(SCHEDULE_FILE, response.url).href;
    const parsed = parseTarjetarojatv(await fetchNext(scheduleUrl));
    if (!parsed) {
      throw new SourceUnavailableError(
        scheduleUrl,
        "the schedule file is not JSON",
        { sourceName: this.name },
      );
    }
    return parsed;
  }
}
