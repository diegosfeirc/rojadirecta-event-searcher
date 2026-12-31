import { fileURLToPath } from "node:url";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

/** Next to `src/` and to `dist/`, so the same path works from both. */
export const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../migrations", import.meta.url),
);

/**
 * Applies the migrations that the database does not have yet, all or none.
 *
 * Drizzle skips a migration older than the last one applied. So a branch that
 * integrates the migrations of another one must generate its own again.
 */
export const runMigrations = (db: NodePgDatabase): Promise<void> =>
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
