import type { Frame } from "playwright";
import type { Segment } from "./parseManifest.ts";

export interface FetchLimits {
  /** The download is cut once it has this much. */
  maxBytes: number;
  /** Limit for the whole request. */
  timeoutMs: number;
  range?: Segment["range"];
}

export interface FrameResponse {
  /** Of the last redirect. */
  url: string;
  status: number;
  /** At most `maxBytes`. */
  bytes: Uint8Array;
  /** Whether the download was cut, by its size or because its time ran out. */
  truncated: boolean;
  /** How long ago the first bytes arrived. Undefined when none did. */
  firstByteAgoMs: number | undefined;
}

/**
 * Downloads the first bytes of `url` as the page inside `frame` would. Many
 * sites answer 404 to anyone else, and this way the DNS of Chromium is used too.
 * Rejects when there is no answer: network failure, CORS, time out before the
 * first byte, or a frame that is gone.
 */
export const fetchInFrame = async (
  frame: Frame,
  url: string,
  { maxBytes, timeoutMs, range }: FetchLimits,
): Promise<FrameResponse> => {
  const request: Download = {
    url,
    maxBytes: range ? Math.min(maxBytes, range.length) : maxBytes,
    timeoutMs,
    // One range of bytes needs no permission of the other site (CORS preflight).
    headers: range
      ? { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` }
      : {},
  };
  const response = await frame.evaluate(download, request);
  // Cut here and not in the page, which copies less this way.
  return { ...response, bytes: response.bytes.subarray(0, maxBytes) };
};

interface Download {
  url: string;
  maxBytes: number;
  timeoutMs: number;
  headers: Record<string, string>;
}

// Runs inside the page, so it cannot use anything from this module.
const download = async ({ url, maxBytes, timeoutMs, headers }: Download) => {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error(`no answer within ${timeoutMs} ms`)),
    timeoutMs,
  );
  try {
    // A cached answer would hide that a live playlist moved on.
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: controller.signal,
    });
    const chunks: Uint8Array[] = [];
    let size = 0;
    let firstByteAt: number | undefined;
    let truncated = false;
    const reader = response.body?.getReader();
    while (reader) {
      let chunk: Uint8Array | undefined;
      try {
        chunk = (await reader.read()).value;
      } catch (error) {
        // What already arrived is still useful.
        if (size === 0) throw error;
        truncated = true;
      }
      if (!chunk) break;
      firstByteAt ??= performance.now();
      chunks.push(chunk);
      size += chunk.length;
      // Only what goes past the limit tells that there was more.
      if (size > maxBytes) {
        truncated = true;
        break;
      }
    }
    controller.abort(); // stops the download of the rest
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return {
      url: response.url,
      status: response.status,
      bytes,
      truncated,
      firstByteAgoMs:
        firstByteAt === undefined ? undefined : performance.now() - firstByteAt,
    };
  } finally {
    clearTimeout(timer);
  }
};
