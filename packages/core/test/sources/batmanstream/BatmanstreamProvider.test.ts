import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../../src/errors.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { BatmanstreamProvider } from "../../../src/sources/batmanstream/BatmanstreamProvider.ts";

const readFixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("rejects with SourceUnavailableError when the embedded widget reports it is a clone", async () => {
  const fetcher = vi.fn<PageFetcher>((url) => {
    if (url === "https://batmanstream.buzz/") {
      return Promise.resolve({
        url,
        body: readFixture("batmanstream.html"),
        contentType: "text/html",
      });
    }
    return Promise.resolve({
      url,
      body: readFixture("widget-clone.html"),
      contentType: "text/html",
    });
  });
  const provider = new BatmanstreamProvider({
    urls: ["https://batmanstream.buzz/"],
    fetcher,
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toThrow(
    /This is a clone/i,
  );
  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
});
