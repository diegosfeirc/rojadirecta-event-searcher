import { test as base } from "vitest";
import { LocalServer } from "../../src/local/LocalServer.ts";

/** `test` with `url`: an empty database served on a free port, for the code that connects by the network. */
export const test = base.extend(
  "url",
  // Vitest needs a destructuring pattern even when a fixture uses none.
  // eslint-disable-next-line no-empty-pattern
  async ({}, { onCleanup }) => {
    const server = await LocalServer.start({ port: 0 });
    onCleanup(() => server.stop());
    return server.url;
  },
);
