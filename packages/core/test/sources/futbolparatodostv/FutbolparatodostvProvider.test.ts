import { expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../../src/errors.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { FutbolparatodostvProvider } from "../../../src/sources/futbolparatodostv/FutbolparatodostvProvider.ts";
import { buildEvent } from "../../support/domainFixtures.ts";

const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("tries all configured URLs and rejects with SourceUnavailableError", async () => {
  const fetcher: PageFetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("ERR_NAME_NOT_RESOLVED"))
    .mockResolvedValueOnce({
      url: "https://fallback.example/",
      body: new Uint8Array(),
    });
  const provider = new FutbolparatodostvProvider({
    urls: ["https://futbolparatodostv.la", "https://fallback.example/"],
    fetcher,
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("rejects with the reason of an aborted signal, even for an event of another source", async () => {
  const reason = new Error("cancelled");
  const provider = new FutbolparatodostvProvider({
    urls: [],
    fetcher: vi.fn(),
  });

  await expect(
    provider.getStreams(buildEvent(), { signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);
  await expect(provider.getStreams(buildEvent())).resolves.toEqual([]);
});
