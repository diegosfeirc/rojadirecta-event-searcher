import type { PageResponse } from "../../scraping/fetchWithFallback.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../scraping/ScheduleProvider.ts";
import type { ParsedSchedule } from "../../scraping/sourceEvents.ts";
import { parseTiroalpalo, TIROALPALO_SOURCE_ID } from "./parseTiroalpalo.ts";

/** `SourceProvider` adapter for `tiroalpaloffic.net/directo`. */
export class TiroalpaloProvider extends ScheduleProvider {
  readonly id = TIROALPALO_SOURCE_ID;
  protected readonly name = "TiroAlPalo";

  protected readSchedule(
    response: PageResponse,
    { now }: ReadContext,
  ): ParsedSchedule {
    return parseTiroalpalo(response, now);
  }
}
