import { load } from "cheerio";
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
  type PageResponse,
} from "../../scraping/fetchWithFallback.ts";
import { resolveHttpUrl } from "../../scraping/resolveHttpUrl.ts";

export const BATMANSTREAM_SOURCE_ID = "batmanstream";

export interface BatmanstreamProviderOptions {
  urls: readonly string[];
  fetcher?: PageFetcher;
}

/** Extracts the embedded StreamThunder widget iframe URL from `batmanstream.buzz`. */
export const findBatmanstreamWidgetUrl = (
  response: PageResponse,
): string | undefined => {
  const $ = load(decodeHtml(response.body));
  const src = $('iframe[src*="streamsthunder"]').first().attr("src");
  return resolveHttpUrl(src, response.url);
};

/** Detects the clone warning shown by the embedded widget instead of a real schedule. */
export const widgetCloneReason = (
  response: PageResponse,
): string | undefined => {
  const $ = load(decodeHtml(response.body));
  const notice = $(".notevents").first().text().replace(/\s+/g, " ").trim();
  if (/this is a clone/i.test(notice)) return notice;
  return undefined;
};

/**
 * `SourceProvider` adapter for `batmanstream.buzz`.
 * On 2026-12-31 its embedded widget reported `"This is a clone, please use streamsthunder.tv"`
 * and listed no events; the adapter rejects with `SourceUnavailableError` instead of
 * disguising that outage as an empty schedule.
 */
export class BatmanstreamProvider implements SourceProvider {
  readonly id = BATMANSTREAM_SOURCE_ID;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;

  constructor({ urls, fetcher = fetchPage }: BatmanstreamProviderOptions) {
    this.urls = [...urls];
    this.fetcher = fetcher;
  }

  async listEvents(
    range: TimeRange,
    options: RequestOptions = {},
  ): Promise<SportsEvent[]> {
    void range;
    await this.checkWidget(options.signal);
    return [];
  }

  async getStreams(
    event: SportsEvent,
    options: RequestOptions = {},
  ): Promise<Stream[]> {
    options.signal?.throwIfAborted();
    const ownRefs = event.sources.filter((ref) => ref.sourceId === this.id);
    if (ownRefs.length === 0) return [];
    await this.checkWidget(options.signal);
    return [];
  }

  private checkWidget(signal?: AbortSignal): Promise<void> {
    return readFirstWorkingUrl(
      "BatmanStream",
      this.urls,
      async (response, abortSignal) => {
        const cloneNotice = widgetCloneReason(response);
        if (cloneNotice) {
          throw new SourceUnavailableError(response.url, cloneNotice, {
            sourceName: "BatmanStream",
          });
        }
        const widgetUrl = findBatmanstreamWidgetUrl(response);
        if (!widgetUrl) {
          throw new SourceUnavailableError(
            response.url,
            "no schedule widget iframe found",
            { sourceName: "BatmanStream" },
          );
        }
        const widgetResp = await this.fetcher(widgetUrl, {
          signal: abortSignal,
        });
        const widgetNotice = widgetCloneReason(widgetResp);
        if (widgetNotice) {
          throw new SourceUnavailableError(widgetResp.url, widgetNotice, {
            sourceName: "BatmanStream",
          });
        }
        throw new SourceUnavailableError(
          widgetResp.url,
          "schedule widget format is not available",
          { sourceName: "BatmanStream" },
        );
      },
      { fetcher: this.fetcher, signal },
    );
  }
}
