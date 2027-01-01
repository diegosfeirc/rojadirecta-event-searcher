import { afterEach, expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../src/errors.ts";
import {
  fetchPage,
  readFirstWorkingUrl,
} from "../../src/scraping/fetchWithFallback.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ok = (url: string, body = "ok") => ({
  url,
  body: new TextEncoder().encode(body),
});

test("falls back to the next URL when an earlier one fails", async () => {
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(ok("https://second.test/"));

  const result = await readFirstWorkingUrl(
    "Example",
    ["https://first.test/", "https://second.test/"],
    (resp) => resp.url,
    { fetcher },
  );

  expect(result).toBe("https://second.test/");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("rejects with SourceUnavailableError listing all failed URLs", async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error("HTTP 503"));

  await expect(
    readFirstWorkingUrl(
      "Example",
      ["https://a.test/", "https://b.test/"],
      () => "never",
      { fetcher },
    ),
  ).rejects.toThrow(SourceUnavailableError);
});

test("rejects immediately when no URLs are configured", async () => {
  await expect(
    readFirstWorkingUrl("Example", [], () => "never"),
  ).rejects.toBeInstanceOf(SourceUnavailableError);
});

test("honors an already aborted signal without fetching anything", async () => {
  const controller = new AbortController();
  const reason = new Error("cancelled");
  controller.abort(reason);
  const fetcher = vi.fn();

  await expect(
    readFirstWorkingUrl("Example", ["https://a.test/"], () => "never", {
      fetcher,
      signal: controller.signal,
    }),
  ).rejects.toBe(reason);
  expect(fetcher).not.toHaveBeenCalled();
});

test("tries the next URL when one takes too long, even in a later request", async () => {
  vi.useFakeTimers();
  const signals: AbortSignal[] = [];
  const result = readFirstWorkingUrl(
    "Example",
    ["https://hangs.test/", "https://works.test/"],
    ({ url }, signal) => {
      signals.push(signal);
      return url === "https://hangs.test/"
        ? new Promise<string>(() => undefined)
        : url;
    },
    { fetcher: (url) => Promise.resolve(ok(url)), urlTimeoutMs: 1_000 },
  );

  await vi.advanceTimersByTimeAsync(1_000);

  await expect(result).resolves.toBe("https://works.test/");
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
});

test("rejects with the reason when the signal aborts while reading", async () => {
  const controller = new AbortController();
  const reason = new Error("cancelled");

  await expect(
    readFirstWorkingUrl(
      "Example",
      ["https://a.test/", "https://b.test/"],
      () => {
        controller.abort(reason);
        return "parsed";
      },
      {
        fetcher: (url) => Promise.resolve(ok(url)),
        signal: controller.signal,
      },
    ),
  ).rejects.toBe(reason);
});

test("releases the connection of a response with an error status", async () => {
  const cancel = vi.fn();
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      new Response(new ReadableStream({ cancel }), {
        status: 503,
        statusText: "Service Unavailable",
      }),
    ),
  );

  await expect(fetchPage("https://a.test/")).rejects.toThrow(
    "HTTP 503 Service Unavailable",
  );
  expect(cancel).toHaveBeenCalledOnce();
});
