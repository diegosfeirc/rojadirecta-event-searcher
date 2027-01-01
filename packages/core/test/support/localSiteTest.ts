import { test as base } from "vitest";
import { openLocalSite } from "./localSite.ts";

/**
 * `test` with the fixture of the tests that need a real server:
 * - `server`: one local server, with its Chromium, for the whole file.
 * - `site`: the same one, empty again when the test ends.
 */
export const test = base
  // eslint-disable-next-line no-empty-pattern -- Vitest needs the pattern, see siteTest.ts
  .extend("server", { scope: "file" }, async ({}, { onCleanup }) => {
    const server = await openLocalSite();
    onCleanup(() => server.close());
    return server;
  })
  .extend("site", async ({ server }, { onCleanup }) => {
    onCleanup(() => server.reset());
    return Promise.resolve(server);
  })
  // A page in a context of its own, closed when the test ends.
  .extend("page", async ({ site }, { onCleanup }) => {
    const context = await site.browser.newContext();
    onCleanup(() => context.close());
    return context.newPage();
  });
