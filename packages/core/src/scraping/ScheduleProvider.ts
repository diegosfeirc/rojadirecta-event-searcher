import type {
  RequestOptions,
  SourceProvider,
  TimeRange,
} from "../domain/SourceProvider.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import type { Stream } from "../domain/Stream.ts";
import {
  fetchPage,
  readFirstWorkingUrl,
  type PageFetcher,
  type PageResponse,
} from "./fetchWithFallback.ts";
import {
  filterEventsInRange,
  selectStreamsForEvent,
  type ParsedSchedule,
} from "./sourceEvents.ts";

/** How long `getStreams` can reuse a schedule, so that asking for many events reads the site once. */
const MEMORY_MS = 60_000;

export interface ScheduleProviderOptions {
  /** Configured URLs tried in order with fallback. Never hardcoded here. */
  urls: readonly string[];
  fetcher?: PageFetcher;
  /** Limit for each URL, with every page it leads to. */
  urlTimeoutMs?: number;
  /** The clock, for the sites that do not write the whole date. */
  now?: () => Date;
}

/** What a site has at hand to read its schedule. */
export interface ReadContext {
  now: Date;
  /** Requests another page that the first one leads to. */
  fetchNext: (url: string) => Promise<PageResponse>;
}

/**
 * A source that publishes its whole schedule at once. Each site only says how
 * to read it.
 */
export abstract class ScheduleProvider implements SourceProvider {
  abstract readonly id: string;
  /** For the messages of the errors. */
  protected abstract readonly name: string;
  private readonly urls: readonly string[];
  private readonly fetcher: PageFetcher;
  private readonly urlTimeoutMs: number | undefined;
  private readonly now: () => Date;
  private lastRead: { schedule: ParsedSchedule; at: number } | undefined;

  constructor({
    urls,
    fetcher = fetchPage,
    urlTimeoutMs,
    now = () => new Date(),
  }: ScheduleProviderOptions) {
    this.urls = [...urls];
    this.fetcher = fetcher;
    this.urlTimeoutMs = urlTimeoutMs;
    this.now = now;
  }

  /** Always reads the site. */
  async listEvents(
    range: TimeRange,
    { signal }: RequestOptions = {},
  ): Promise<SportsEvent[]> {
    const { events } = await this.loadSchedule(signal);
    return filterEventsInRange(events, range);
  }

  /** Reads the site only if the last schedule is more than a minute old. */
  async getStreams(
    event: SportsEvent,
    { signal }: RequestOptions = {},
  ): Promise<Stream[]> {
    signal?.throwIfAborted();
    if (!event.sources.some((ref) => ref.sourceId === this.id)) return [];
    const { streamsByEventId } =
      this.rememberedSchedule() ?? (await this.loadSchedule(signal));
    return selectStreamsForEvent(event, this.id, streamsByEventId);
  }

  /**
   * Reads the schedule from one of the configured URLs.
   * @throws ScraperError when the page is not the one it expects: the next URL
   * is tried. The message does not need the name of the source nor its URL,
   * which are added here.
   */
  protected abstract readSchedule(
    response: PageResponse,
    context: ReadContext,
  ): ParsedSchedule | Promise<ParsedSchedule>;

  private rememberedSchedule(): ParsedSchedule | undefined {
    if (!this.lastRead) return undefined;
    const age = this.now().getTime() - this.lastRead.at;
    return age < MEMORY_MS ? this.lastRead.schedule : undefined;
  }

  private async loadSchedule(signal?: AbortSignal): Promise<ParsedSchedule> {
    const now = this.now();
    const schedule = await readFirstWorkingUrl(
      this.name,
      this.urls,
      (response, deadline) =>
        this.readSchedule(response, {
          now,
          fetchNext: (url) => this.fetcher(url, { signal: deadline }),
        }),
      { fetcher: this.fetcher, signal, urlTimeoutMs: this.urlTimeoutMs },
    );
    const at = now.getTime();
    // A slow answer must not replace the one of a read that started later.
    if (!this.lastRead || this.lastRead.at <= at) {
      this.lastRead = { schedule, at };
    }
    return schedule;
  }
}
