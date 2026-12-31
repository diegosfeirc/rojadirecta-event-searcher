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
  findPpvApiUrl,
  parseStream2watch,
  STREAM2WATCH_SOURCE_ID,
  type ParsedStream2watchPage,
} from "./parseStream2watch.ts";

export interface Stream2watchProviderOptions {
  urls: readonly string[];
  fetcher?: PageFetcher;
  timeZone?: string;
  referenceDate?: Date;
}

/** `SourceProvider` adapter for `stream2watch.sbs`. */
export class Stream2watchProvider implements SourceProvider {
  readonly id = STREAM2WATCH_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;
  private readonly timeZone: string | undefined;
  private readonly referenceDate: Date | undefined;

  constructor({
    urls,
    fetcher = fetchPage,
    timeZone,
    referenceDate,
  }: Stream2watchProviderOptions) {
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

  private loadSchedule(signal?: AbortSignal): Promise<ParsedStream2watchPage> {
    return readFirstWorkingUrl(
      "Stream2Watch",
      this.urls,
      async (response, abortSignal) => {
        const direct = parseStream2watch(response, {
          timeZone: this.timeZone,
          referenceDate: this.referenceDate,
        });
        if (direct) return direct;

        const apiUrl = findPpvApiUrl(response);
        if (!apiUrl) {
          throw new SourceUnavailableError(
            response.url,
            "the page has neither match cards nor a PPV API URL",
            { sourceName: "Stream2Watch" },
          );
        }
        const apiResp = await this.fetcher(apiUrl, { signal: abortSignal });
        const parsed = parseStream2watch(apiResp, {
          timeZone: this.timeZone,
          referenceDate: this.referenceDate,
        });
        if (!parsed) {
          throw new SourceUnavailableError(
            apiResp.url,
            "the PPV API returned no streams payload",
            { sourceName: "Stream2Watch" },
          );
        }
        return parsed;
      },
      { fetcher: this.fetcher, signal },
    );
  }
}
