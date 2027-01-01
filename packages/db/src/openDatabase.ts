import { describeFailure } from "@event-searcher/core";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export interface OpenDatabaseOptions {
  /** How many connections are open at most. A small process needs few. */
  maxConnections?: number;
  /** Told when an idle connection breaks. The pool replaces it on its own. */
  onConnectionLost?: (error: Error) => void;
}

export interface OpenDatabase {
  db: NodePgDatabase;
  /** Waits for the queries that are running, then closes every connection. */
  close: () => Promise<void>;
}

const DEFAULT_MAX_CONNECTIONS = 10;

/** Prepares a pool of connections. It connects with the first query, not before. */
export const openDatabase = (
  url: string,
  {
    maxConnections = DEFAULT_MAX_CONNECTIONS,
    onConnectionLost = (error) =>
      console.error(`Lost a database connection: ${describeFailure(error)}`),
  }: OpenDatabaseOptions = {},
): OpenDatabase => {
  const pool = new Pool({ connectionString: url, max: maxConnections });
  // Without a listener, a restart of the server would end this process.
  pool.on("error", onConnectionLost);
  return { db: drizzle({ client: pool }), close: () => pool.end() };
};
