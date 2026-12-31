import type {
  RequestOptions,
  SourceProvider,
  TimeRange,
} from "../../domain/SourceProvider.ts";
import type { SportsEvent } from "../../domain/SportsEvent.ts";
import type { Stream } from "../../domain/Stream.ts";
import { SourceUnavailableError } from "../../errors.ts";
import {
  fetchPage,
  readFirstWorkingUrl,
  type PageFetcher,
} from "../../scraping/fetchWithFallback.ts";
import { filterEventsInRange } from "../../scraping/sourceEvents.ts";
import {
  parseTarjetarojatv,
  TARJETAROJATV_SOURCE_ID,
  type ParsedTarjetarojatvPage,
} from "./parseTarjetarojatv.ts";

export interface TarjetarojatvProviderOptions {
  urls: readonly string[];
  fetcher?: PageFetcher;
  timeZone?: string;
  referenceDate?: Date;
}

/** `SourceProvider` adapter for `tarjetarojatv.bid`. */
export class TarjetarojatvProvider implements SourceProvider {
  readonly id = TARJETAROJATV_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;
  private readonly timeZone: string | undefined;
  private readonly referenceDate: Date | undefined;

  constructor({
    urls,
    fetcher = fetchPage,
    timeZone,
    referenceDate,
  }: TarjetarojatvProviderOptions) {
    this.urls = [...urls];
    this.fetcher = fetcher;
    this.timeZone = timeZone;
    this.referenceDate = referenceDate;
  }

  async listEvents(
    range: TimeRange,
    options: RequestOptions = {},
  ): Promise<SportsEvent[]> {
    const { events } = await this.loadSchedule(options.signal);
    return filterEventsInRange(events, range);
  }

  async getStreams(
    event: SportsEvent,
    options: RequestOptions = {},
  ): Promise<Stream[]> {
    const ownRefs = event.sources.filter((ref) => ref.sourceId === this.id);
    if (ownRefs.length === 0) return [];
    const { streamsByEventId } = await this.loadSchedule(options.signal);
    const seen = new Set<string>();
    const streams: Stream[] = [];
    for (const ref of ownRefs) {
      for (const stream of streamsByEventId.get(
        `${this.id}:${ref.externalId}`,
      ) ?? []) {
        if (!seen.has(stream.url)) {
          seen.add(stream.url);
          streams.push(stream);
        }
      }
    }
    return streams;
  }

  private loadSchedule(signal?: AbortSignal): Promise<ParsedTarjetarojatvPage> {
    return readFirstWorkingUrl(
      "TarjetaRojaTV",
      this.urls,
      (response) => {
        const parsed = parseTarjetarojatv(response, {
          timeZone: this.timeZone,
          referenceDate: this.referenceDate,
        });
        if (parsed.events.length === 0) {
          throw new SourceUnavailableError(
            response.url,
            "the page lists no event cards",
            { sourceName: "TarjetaRojaTV" },
          );
        }
        return parsed;
      },
      { fetcher: this.fetcher, signal },
    );
  }
}
