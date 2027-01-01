import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import {
  FUTBOLPARAPOBRES_SOURCE_ID,
  parseFutbolparapobres,
} from "./parseFutbolparapobres.ts";

/** `SourceProvider` adapter for `futbolparapobres.com` (raw HTML, never executes ad redirects). */
export class FutbolparapobresProvider extends ScheduleProvider {
  readonly id = FUTBOLPARAPOBRES_SOURCE_ID;
  protected readonly name = "FutbolParaPobres";

  protected readSchedule(
    response: PageResponse,
    { now }: ReadContext,
  ): ParsedSchedule {
    return parseFutbolparapobres(response, now);
  }
}
