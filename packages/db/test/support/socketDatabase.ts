import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { test as base } from "vitest";

/** `test` with `url`: an empty database served on a free port, for the code that connects by the network. */
export const test = base.extend(
  "url",
  // Vitest needs a destructuring pattern even when a fixture uses none.
  // eslint-disable-next-line no-empty-pattern
  async ({}, { onCleanup }) => {
    const client = await PGlite.create();
    const server = new PGLiteSocketServer({
      db: client,
      port: 0,
      maxConnections: 10,
    });
    await server.start();
    onCleanup(async () => {
      await server.stop();
      await client.close();
    });
    return `postgresql://postgres:postgres@${server.getServerConn()}/postgres`;
  },
);
