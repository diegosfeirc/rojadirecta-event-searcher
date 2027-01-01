import pLimit, { type LimitFunction } from "p-limit";
import type { Browser } from "playwright";
import type { Stream } from "../domain/Stream.ts";
import { BrowserClosedError } from "../errors.ts";
import { StreamProbe, type StreamMeasurement } from "./StreamProbe.ts";

export const DEFAULT_CONCURRENCY = 3;
export const DEFAULT_TIMEOUT_MS = 15_000;

export interface StreamMeterOptions {
  /** How many streams are open at once, among all the calls to the meter. */
  concurrency?: number;
  /** Limit for each stream, not counting its wait for a turn. */
  timeoutMs?: number;
}

export interface MeasuredStreams {
  /**
   * Copies in the order received, without the streams that are gone. The live
   * ones have their `quality`, when it could be read, and their `latencyMs`.
   * The unknown ones have neither, so that an old measurement does not survive.
   */
  streams: Stream[];
  /** One per stream received, in the same order, the gone ones included. */
  measurements: StreamMeasurement[];
}

/**
 * Opens streams to measure their real quality and latency, and to find out
 * which ones no longer exist. It plays nothing and clicks on nothing.
 *
 * A stream without a playlist keeps its turn until its time runs out, so a call
 * with many of them takes long. The caller owns the browser.
 *
 * Launch the full Chromium (`channel: "chromium"`), as `launchBrowser` does with
 * a DNS over HTTPS resolver. The headless shell names itself in a header of its
 * own, and the streams of the sites that refuse it end as unknown.
 */
export class StreamMeter {
  private readonly browser: Browser;
  private readonly timeoutMs: number;
  private readonly limit: LimitFunction;
  private userAgent: Promise<string> | undefined;

  constructor(
    browser: Browser,
    {
      concurrency = DEFAULT_CONCURRENCY,
      timeoutMs = DEFAULT_TIMEOUT_MS,
    }: StreamMeterOptions = {},
  ) {
    this.browser = browser;
    this.timeoutMs = timeoutMs;
    this.limit = pLimit(concurrency);
  }

  /**
   * Measures each URL once, even if several streams share it. What a site does
   * never rejects the call: it ends in the measurement of its stream. When the
   * call rejects, the tabs it had opened are already closed.
   * @throws BrowserClosedError
   * @throws the reason of `signal` when it aborts
   */
  async measure(
    streams: readonly Stream[],
    { signal }: { signal?: AbortSignal } = {},
  ): Promise<MeasuredStreams> {
    // An abort that already happened would never reach the listener.
    signal?.throwIfAborted();
    const byUrl = new Map<string, Stream>();
    for (const stream of streams) {
      if (!byUrl.has(stream.url)) byUrl.set(stream.url, stream);
    }

    // Ends every measurement of this call when it is aborted or one of them fails.
    const stop = new AbortController();
    const stopped = Promise.withResolvers<never>();
    const onAbort = () => {
      stop.abort(signal?.reason);
      stopped.reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const open = new Set<Promise<StreamMeasurement>>();
    const takeTurn = (stream: Stream) =>
      this.limit(() => {
        stop.signal.throwIfAborted(); // it stopped while this one was in the queue
        const probing = this.probe(stream, stop.signal);
        open.add(probing);
        return probing;
      });

    try {
      const results = await Promise.race([
        stopped.promise,
        Promise.all([...byUrl.values()].map(takeTurn)),
      ]);
      return applyMeasurements(streams, results);
    } finally {
      signal?.removeEventListener("abort", onAbort);
      stop.abort();
      // Only its own: the queue may be waiting for the turns of other calls.
      await Promise.allSettled(open);
    }
  }

  private async probe(
    stream: Stream,
    signal: AbortSignal,
  ): Promise<StreamMeasurement> {
    this.userAgent ??= readUserAgent(this.browser);
    const userAgent = await this.userAgent;
    signal.throwIfAborted();
    const probe = await StreamProbe.open(this.browser, stream, {
      timeoutMs: this.timeoutMs,
      userAgent,
      signal,
    });
    try {
      return await probe.measure();
    } finally {
      await probe.close();
    }
  }
}

const applyMeasurements = (
  streams: readonly Stream[],
  results: readonly StreamMeasurement[],
): MeasuredStreams => {
  const byUrl = new Map(results.map((result) => [result.url, result]));
  const measured: MeasuredStreams = { streams: [], measurements: [] };
  for (const stream of streams) {
    const result = byUrl.get(stream.url);
    if (!result) throw new Error(`${stream.url} was not measured.`);
    measured.measurements.push(result);
    if (result.status === "gone") continue;
    const copy = { ...stream };
    delete copy.quality;
    delete copy.latencyMs;
    if (result.status === "live") {
      if (result.quality !== undefined) copy.quality = result.quality;
      copy.latencyMs = result.latencyMs;
    }
    measured.streams.push(copy);
  }
  return measured;
};

/**
 * The real name of the browser without the mark of its headless mode, because
 * some sites answer 403 to it. The version and the system stay true.
 * @throws BrowserClosedError
 */
const readUserAgent = async (browser: Browser): Promise<string> => {
  try {
    const session = await browser.newBrowserCDPSession();
    const { userAgent } = await session.send("Browser.getVersion");
    await session.detach();
    return userAgent.replace("HeadlessChrome", "Chrome");
  } catch (error) {
    throw new BrowserClosedError({ cause: error });
  }
};
