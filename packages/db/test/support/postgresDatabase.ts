import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { test as base } from "vitest";
import { openDatabase } from "../../src/openDatabase.ts";
import { runMigrations } from "../../src/runMigrations.ts";

/** A server of Postgres where the tests may create and delete databases. */
export const SERVER_URL = process.env.DATABASE_TEST_URL;

/**
 * `test` with a real server, because PGlite runs one transaction at a time and
 * cannot show that two of them wait for each other:
 * - `server`: the one of `DATABASE_TEST_URL`.
 * - `databaseUrl`: a new database of it, deleted when the test ends.
 * - `db`: connected to that database, with its tables.
 */
export const test = base
  // Vitest needs a destructuring pattern even when a fixture uses none.
  // eslint-disable-next-line no-empty-pattern
  .extend("server", ({}, { onCleanup }) => {
    if (!SERVER_URL) {
      throw new Error(
        "DATABASE_TEST_URL is not set, so there is no Postgres to test with.",
      );
    }
    const { db, close } = openDatabase(SERVER_URL, { maxConnections: 1 });
    onCleanup(close);
    return { db, url: SERVER_URL };
  })
  .extend("databaseUrl", async ({ server }, { onCleanup }) => {
    const name = `test_${randomUUID().replaceAll("-", "")}`;
    await server.db.execute(sql`CREATE DATABASE ${sql.identifier(name)}`);
    onCleanup(async () => {
      await server.db.execute(sql`DROP DATABASE ${sql.identifier(name)}`);
    });
    const url = new URL(server.url);
    url.pathname = `/${name}`;
    return url.href;
  })
  .extend("db", async ({ databaseUrl }, { onCleanup }) => {
    const { db, close } = openDatabase(databaseUrl);
    onCleanup(close);
    await runMigrations(db);
    return db;
  });
