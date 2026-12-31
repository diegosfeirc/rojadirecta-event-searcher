import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../../src/errors.ts";
import type { PageFetcher } from "../../../src/scraping/fetchWithFallback.ts";
import { RusticotvProvider } from "../../../src/sources/rusticotv/RusticotvProvider.ts";

const readFixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

test("follows the agenda iframe and returns [] when the menu genuinely has no events", async () => {
  const fetcher = vi.fn<PageFetcher>((url) => {
    if (url === "https://rusticotv.st/") {
      return Promise.resolve({
        url,
        body: readFixture("rusticotv.html"),
        contentType: "text/html",
      });
    }
    if (url === "https://rusticotv.st/agenda.php") {
      return Promise.resolve({
        url,
        body: readFixture("agenda-empty.html"),
        contentType: "text/html",
      });
    }
    return Promise.reject(new Error(`Unexpected URL ${url}`));
  });
  const provider = new RusticotvProvider({
    urls: ["https://rusticotv.st/"],
    fetcher,
  });

  await expect(provider.listEvents(WIDE_RANGE)).resolves.toEqual([]);
});

test("rejects with SourceUnavailableError when neither agenda menu nor iframe exists", async () => {
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({
      url,
      body: new TextEncoder().encode("<html><body>blocked</body></html>"),
    }),
  );
  const provider = new RusticotvProvider({
    urls: ["https://rusticotv.st/"],
    fetcher,
  });

  await expect(provider.listEvents(WIDE_RANGE)).rejects.toBeInstanceOf(
    SourceUnavailableError,
  );
});
