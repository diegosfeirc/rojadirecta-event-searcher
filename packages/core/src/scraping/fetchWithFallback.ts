import type { RequestOptions } from "../domain/SourceProvider.ts";
import {
  describeFailure,
  SourceTimeoutError,
  SourceUnavailableError,
} from "../errors.ts";
import { withDeadline } from "../time/withDeadline.ts";

/** A third of the default limit of a whole source: two URLs can hang and the third still has its turn. */
const DEFAULT_URL_TIMEOUT_MS = 10_000;

export interface PageResponse {
  url: string;
  body: Uint8Array;
  contentType?: string;
}

export type PageFetcher = (
  url: string,
  options?: RequestOptions,
) => Promise<PageResponse>;

export interface FallbackOptions {
  fetcher?: PageFetcher;
  signal?: AbortSignal;
  /** Limit for each URL, with every other request that `read` makes for it. */
  urlTimeoutMs?: number;
}

/** Default HTTP fetcher built on Node's global `fetch`. */
export const fetchPage: PageFetcher = async (url, { signal } = {}) => {
  signal?.throwIfAborted();
  const response = await fetch(url, {
    signal,
    headers: {
      accept: "text/html,application/json;q=0.9,*/*;q=0.8",
    },
  });
  if (!response.ok) {
    // An unread body keeps the connection busy. The status is the real failure,
    // so a problem while closing must not replace it.
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`HTTP ${String(response.status)} ${response.statusText}`);
  }
  const buffer = await response.arrayBuffer();
  const contentType = response.headers.get("content-type") ?? undefined;
  return {
    url: response.url || url,
    body: new Uint8Array(buffer),
    ...(contentType ? { contentType } : {}),
  };
};

/**
 * Tries each configured URL in order until `read` succeeds. A URL that takes too
 * long counts as a failure, so one that hangs does not hide the next ones.
 * Stops immediately when `signal` aborts, rejecting with `signal.reason`.
 * @throws SourceUnavailableError when no URL can be read
 */
export const readFirstWorkingUrl = async <T>(
  sourceName: string,
  urls: readonly string[],
  read: (response: PageResponse, signal: AbortSignal) => T | Promise<T>,
  {
    fetcher = fetchPage,
    signal,
    urlTimeoutMs = DEFAULT_URL_TIMEOUT_MS,
  }: FallbackOptions = {},
): Promise<T> => {
  signal?.throwIfAborted();
  if (urls.length === 0) {
    throw new SourceUnavailableError("", "no URLs are configured", {
      sourceName,
    });
  }
  const reasons: string[] = [];
  let lastError: unknown;
  let lastUrl = urls[urls.length - 1] ?? "";
  for (const url of urls) {
    lastUrl = url;
    try {
      const result = await withDeadline(
        async (deadline) =>
          read(await fetcher(url, { signal: deadline }), deadline),
        {
          timeoutMs: urlTimeoutMs,
          timeoutError: () => new SourceTimeoutError(sourceName, urlTimeoutMs),
          signal,
        },
      );
      signal?.throwIfAborted();
      return result;
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      lastError = error;
      reasons.push(`${url}: ${describeFailure(error)}`);
    }
  }
  throw new SourceUnavailableError(lastUrl, reasons.join("; "), {
    cause: lastError,
    sourceName,
  });
};
