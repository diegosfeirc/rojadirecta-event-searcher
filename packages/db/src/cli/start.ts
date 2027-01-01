import { fileURLToPath } from "node:url";
import { describeFailure } from "@event-searcher/core";
import { LocalServer } from "../local/LocalServer.ts";

/** Not 5432, which an installed Postgres takes. The same as in .env.example. */
const PORT = 5433;
const FOLDER = fileURLToPath(new URL("../../.pglite", import.meta.url));

try {
  const server = await LocalServer.start({ folder: FOLDER, port: PORT });
  console.log(`Postgres is ready at ${server.url}. Press Ctrl+C to stop it.`);
  const stop = () => void server.stop();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch (error) {
  console.error(`Could not start the database: ${describeFailure(error)}`);
  process.exitCode = 1;
}
