import { ConfigError } from "@event-searcher/core";
import { z } from "zod";

/** The database that `pnpm db:start` serves. */
const LOCAL_URL = "postgresql://postgres:postgres@127.0.0.1:5433/postgres";

const POSTGRES_URL =
  "must be a Postgres URL, like postgresql://user:password@host:5432/name";

/** The variables of .env that this package reads, by name. */
export const databaseEnvironmentSchema = z.object({
  DATABASE_URL: z.preprocess(
    // A blank variable is the same as a missing one, as in the config of core.
    (value) => (typeof value === "string" ? value.trim() || undefined : value),
    z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }).default(LOCAL_URL),
  ),
});

export interface DatabaseConfig {
  /** It holds the password: never log it. */
  url: string;
}

/**
 * Reads where the database is from an environment, which only the entry points
 * pass in.
 * @throws ConfigError that names the variable and never shows its value
 */
export const loadDatabaseConfig = (
  environment: NodeJS.ProcessEnv,
): DatabaseConfig => {
  const result = databaseEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    // Not one per issue: a bad URL breaks several rules, and one sentence covers them.
    throw new ConfigError([`DATABASE_URL: ${POSTGRES_URL}`]);
  }
  return { url: result.data.DATABASE_URL };
};
