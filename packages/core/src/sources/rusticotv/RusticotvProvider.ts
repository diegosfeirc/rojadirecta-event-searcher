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
  findAgendaIframeUrl,
  parseRusticotvAgenda,
  RUSTICOTV_SOURCE_ID,
  type ParsedRusticotvPage,
} from "./parseRusticotv.ts";

export interface RusticotvProviderOptions {
  urls: readonly string[];
  fetcher?: PageFetcher;
  timeZone?: string;
  referenceDate?: Date;
}

/** `SourceProvider` adapter for `rusticotv.st` (`agenda.php` inside an iframe). */
export class RusticotvProvider implements SourceProvider {
  readonly id = RUSTICOTV_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;
  private readonly timeZone: string | undefined;
  private readonly referenceDate: Date | undefined;

  constructor({
    urls,
    fetcher = fetchPage,
    timeZone,
    referenceDate,
  }: RusticotvProviderOptions) {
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

  private loadSchedule(signal?: AbortSignal): Promise<ParsedRusticotvPage> {
    return readFirstWorkingUrl(
      "RusticoTV",
      this.urls,
      async (response, abortSignal) => {
        const direct = parseRusticotvAgenda(response, {
          timeZone: this.timeZone,
          referenceDate: this.referenceDate,
        });
        if (direct) return direct;

        const iframeUrl = findAgendaIframeUrl(response);
        if (!iframeUrl) {
          throw new SourceUnavailableError(
            response.url,
            "the page has neither an agenda menu nor an agenda iframe",
            { sourceName: "RusticoTV" },
          );
        }
        const agendaResp = await this.fetcher(iframeUrl, {
          signal: abortSignal,
        });
        const parsed = parseRusticotvAgenda(agendaResp, {
          timeZone: this.timeZone,
          referenceDate: this.referenceDate,
        });
        if (!parsed) {
          throw new SourceUnavailableError(
            agendaResp.url,
            "the agenda frame contains no menu",
            { sourceName: "RusticoTV" },
          );
        }
        return parsed;
      },
      { fetcher: this.fetcher, signal },
    );
  }
}
