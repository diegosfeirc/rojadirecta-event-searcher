import { expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../src/errors.ts";
import { readFirstWorkingUrl } from "../../src/scraping/fetchWithFallback.ts";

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
