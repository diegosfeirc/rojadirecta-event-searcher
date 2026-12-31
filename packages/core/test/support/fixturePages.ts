import { readFileSync } from "node:fs";
import type { PageFetcher } from "../../src/scraping/fetchWithFallback.ts";

/** Covers every date of the fixtures. */
export const WIDE_RANGE = {
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2028-01-01T00:00:00Z"),
};

/** @param testUrl the `import.meta.url` of the test, which has its own `fixtures/` */
export const readFixture = (testUrl: string, name: string): Uint8Array =>
  readFileSync(new URL(`./fixtures/${name}`, testUrl));

/** A fetcher that knows only these pages, by their URL, and fails for any other one. */
export const servePages =
  (pages: Readonly<Record<string, string | Uint8Array>>): PageFetcher =>
  (url) => {
    const page = pages[url];
    if (page === undefined) {
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    }
    const body =
      typeof page === "string" ? new TextEncoder().encode(page) : page;
    return Promise.resolve({ url, body });
  };
