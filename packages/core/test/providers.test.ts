import { expect, test, vi } from "vitest";
import { KNOWN_SOURCES } from "../src/config.ts";

// The providers read the sites over HTTP, so they must not need a browser.
vi.mock("playwright", () => {
  throw new Error("The entry of the providers loaded playwright.");
});

test("exports one provider for each known source, and loads without Playwright", async () => {
  const providers = await import("../src/providers.ts");

  const ids = Object.values(providers).map(
    (Provider) => new Provider({ urls: [] }).id,
  );

  expect(ids.sort()).toEqual([...KNOWN_SOURCES].sort());
});
