import type { RequestOptions } from "../domain/SourceProvider.ts";
import { describeFailure, SourceUnavailableError } from "../errors.ts";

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
 * Tries each configured URL in order until `read` succeeds.
 * Stops immediately when `signal` aborts, rejecting with `signal.reason`.
 * @throws SourceUnavailableError when no URL can be read
 */
export const readFirstWorkingUrl = async <T>(
  sourceName: string,
  urls: readonly string[],
  read: (response: PageResponse, signal?: AbortSignal) => T | Promise<T>,
  { fetcher = fetchPage, signal }: FallbackOptions = {},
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
    signal?.throwIfAborted();
    lastUrl = url;
    try {
      const response = await fetcher(url, { signal });
      signal?.throwIfAborted();
      return await read(response, signal);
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
