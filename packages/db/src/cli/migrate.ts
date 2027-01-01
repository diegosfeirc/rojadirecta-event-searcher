import { ConfigError, describeFailure } from "@event-searcher/core";
import { loadDatabaseConfig } from "../config.ts";
import { openDatabase } from "../openDatabase.ts";
import { runMigrations } from "../runMigrations.ts";

/** Drizzle wraps the error of the database, which is the one that explains it. */
const rootCause = (error: unknown): unknown =>
  error instanceof Error && error.cause !== undefined
    ? rootCause(error.cause)
    : error;

const explain = (error: unknown): string => {
  const cause = rootCause(error);
  // When a name has several addresses and none answers, there is only a code.
  const code = cause instanceof Error && "code" in cause ? cause.code : "";
  return describeFailure(cause) || String(code);
};

try {
  const { url } = loadDatabaseConfig(process.env);
  const { db, close } = openDatabase(url, { maxConnections: 1 });
  try {
    await runMigrations(db);
  } finally {
    await close();
  }
  console.log("The database is up to date.");
} catch (error) {
  // Only messages: a whole error could show how the database is reached.
  console.error(`Could not migrate the database: ${explain(error)}`);
  if (error instanceof ConfigError) {
    for (const problem of error.problems) console.error(`  ${problem}`);
  }
  process.exitCode = 1;
}
