import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { test as base } from "vitest";
import { MIGRATIONS_FOLDER } from "../../src/runMigrations.ts";
import type { Database } from "../../src/schema.ts";

/**
 * `test` with a database made by the real migrations:
 * - `migrated`: one Postgres in memory for the whole file.
 * - `db`: the same one, emptied before each test.
 */
export const test = base
  // Vitest reads the fixtures a function uses from its parameter, which must
  // be a destructuring pattern even when it uses none.
  // eslint-disable-next-line no-empty-pattern
  .extend("migrated", { scope: "file" }, async ({}, { onCleanup }) => {
    const client = await PGlite.create();
    onCleanup(() => client.close());
    const db = drizzle({ client });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return db;
  })
  .extend("db", async ({ migrated }): Promise<Database> => {
    await migrated.execute(sql`TRUNCATE sources, events CASCADE`);
    return migrated;
  });
