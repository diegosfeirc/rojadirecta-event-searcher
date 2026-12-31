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

export const FUTBOLPARATODOSTV_SOURCE_ID = "futbolparatodostv";

export interface FutbolparatodostvProviderOptions {
  urls: readonly string[];
  fetcher?: PageFetcher;
}

/**
 * `SourceProvider` adapter for `futbolparatodostv.la`.
 * On 2026-12-31 the domain failed DNS resolution (`ERR_NAME_NOT_RESOLVED`) even
 * through DoH (`1.1.1.1`), so this adapter keeps the configured URLs and rejects
 * with `SourceUnavailableError` instead of fabricating selectors or returning `[]`.
 */
export class FutbolparatodostvProvider implements SourceProvider {
  readonly id = FUTBOLPARATODOSTV_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;

  constructor({ urls, fetcher = fetchPage }: FutbolparatodostvProviderOptions) {
    this.urls = [...urls];
    this.fetcher = fetcher;
  }

  async listEvents(
    range: TimeRange,
    options: RequestOptions = {},
  ): Promise<SportsEvent[]> {
    void range;
    return readFirstWorkingUrl(
      "FutbolParaTodosTV",
      this.urls,
      (response) => {
        throw new SourceUnavailableError(
          response.url,
          "schedule parser is not implemented because the site was unreachable (DNS error)",
          { sourceName: "FutbolParaTodosTV" },
        );
      },
      { fetcher: this.fetcher, signal: options.signal },
    );
  }

  async getStreams(
    event: SportsEvent,
    options: RequestOptions = {},
  ): Promise<Stream[]> {
    options.signal?.throwIfAborted();
    const ownRefs = event.sources.filter((ref) => ref.sourceId === this.id);
    if (ownRefs.length === 0) return [];
    return readFirstWorkingUrl(
      "FutbolParaTodosTV",
      this.urls,
      (response) => {
        throw new SourceUnavailableError(
          response.url,
          "schedule parser is not implemented because the site was unreachable (DNS error)",
          { sourceName: "FutbolParaTodosTV" },
        );
      },
      { fetcher: this.fetcher, signal: options.signal },
    );
  }
}
