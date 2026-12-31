import type {
  RequestOptions,
  SourceProvider,
  TimeRange,
} from "../../domain/SourceProvider.ts";
import type { SportsEvent } from "../../domain/SportsEvent.ts";
import type { Stream } from "../../domain/Stream.ts";
import { SourceUnavailableError } from "../../errors.ts";
import { decodeHtml } from "../../scraping/decodeHtml.ts";
import {
  fetchPage,
  readFirstWorkingUrl,
  type PageFetcher,
} from "../../scraping/fetchWithFallback.ts";
import { filterEventsInRange } from "../../scraping/sourceEvents.ts";
import {
  findAppScriptUrl,
  findFlyembedApiUrl,
  parseRojadirecta,
  ROJADIRECTA_SOURCE_ID,
  type ParsedSourcePage,
  type RojadirectaParseOptions,
} from "./parseRojadirecta.ts";

export interface RojadirectaProviderOptions extends RojadirectaParseOptions {
  /** Configured URLs tried in order with fallback. Never hardcoded here. */
  urls: readonly string[];
  fetcher?: PageFetcher;
}

/** `SourceProvider` adapter for Rojadirecta (`lrojadirecta.com` & compatible mirrors). */
export class RojadirectaProvider implements SourceProvider {
  readonly id = ROJADIRECTA_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;
  private readonly parseOptions: RojadirectaParseOptions;

  constructor({
    urls,
    fetcher = fetchPage,
    ...parseOptions
  }: RojadirectaProviderOptions) {
    this.urls = [...urls];
    this.fetcher = fetcher;
    this.parseOptions = parseOptions;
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
      const key = `${this.id}:${ref.externalId}`;
      for (const stream of streamsByEventId.get(key) ?? []) {
        if (!seen.has(stream.url)) {
          seen.add(stream.url);
          streams.push(stream);
        }
      }
    }
    return streams;
  }

  private loadSchedule(signal?: AbortSignal): Promise<ParsedSourcePage> {
    return readFirstWorkingUrl(
      "Rojadirecta",
      this.urls,
      async (response, abortSignal) => {
        const direct = parseRojadirecta(response, this.parseOptions);
        if (direct) return direct;

        // `lrojadirecta.com` serves an HTML shell whose `js/app.js` points to
        // the `flyembed` JSON API.
        const appScriptUrl = findAppScriptUrl(response);
        if (!appScriptUrl) {
          throw new SourceUnavailableError(
            response.url,
            "the page has neither events nor a schedule API script",
            { sourceName: "Rojadirecta" },
          );
        }
        const scriptResp = await this.fetcher(appScriptUrl, {
          signal: abortSignal,
        });
        const apiUrl = findFlyembedApiUrl(decodeHtml(scriptResp.body));
        if (!apiUrl) {
          throw new SourceUnavailableError(
            appScriptUrl,
            "could not find the schedule API URL in app.js",
            { sourceName: "Rojadirecta" },
          );
        }
        const apiResp = await this.fetcher(apiUrl, { signal: abortSignal });
        const parsed = parseRojadirecta(apiResp, this.parseOptions);
        if (!parsed) {
          throw new SourceUnavailableError(
            apiResp.url,
            "the schedule API returned no events payload",
            { sourceName: "Rojadirecta" },
          );
        }
        return parsed;
      },
      { fetcher: this.fetcher, signal },
    );
  }
}
