import { sql } from "drizzle-orm";
import { Client } from "pg";
import { expect } from "vitest";
import { openDatabase } from "../../src/openDatabase.ts";
import { test } from "../support/socketDatabase.ts";

test("runs queries with parameters and transactions of many connections at once", async ({
  url,
}) => {
  const { db, close } = openDatabase(url, { maxConnections: 8 });
  try {
    await db.execute(sql`CREATE TABLE counts (id int PRIMARY KEY, total int)`);
    await db.execute(sql`INSERT INTO counts VALUES (1, 0)`);

    await Promise.all(
      Array.from({ length: 80 }, (_, index) =>
        index % 2
          ? db.execute(sql`SELECT ${index}::int AS value`)
          : db.transaction(async (tx) => {
              const { rows } = await tx.execute<{ total: number }>(
                sql`SELECT total FROM counts WHERE id = ${1}`,
              );
              // Wrong if another connection got in the middle.
              await tx.execute(
                sql`UPDATE counts SET total = ${rows[0]!.total + 1}`,
              );
            }),
      ),
    );

    const { rows } = await db.execute(sql`SELECT total FROM counts`);
    expect(rows).toEqual([{ total: 40 }]);
  } finally {
    await close();
  }
});

test("goes on after a query fails", async ({ url }) => {
  const { db, close } = openDatabase(url, { maxConnections: 2 });
  try {
    const results = await Promise.allSettled([
      db.execute(sql`SELECT * FROM missing WHERE id = ${1}`),
      db.transaction((tx) => tx.execute(sql`SELECT ${"x"}::int`)),
      db.execute(sql`SELECT ${1}::int`),
    ]);

    expect(results.map(({ status }) => status)).toEqual([
      "rejected",
      "rejected",
      "fulfilled",
    ]);
  } finally {
    await close();
  }
});

test("undoes the transaction of a connection that closes, and serves the others", async ({
  url,
}) => {
  const { db, close } = openDatabase(url, { maxConnections: 1 });
  const lost = new Client({ connectionString: url });
  lost.on("error", () => undefined);
  try {
    await db.execute(sql`CREATE TABLE notes (id int)`);
    await lost.connect();
    await lost.query("BEGIN");
    await lost.query("INSERT INTO notes VALUES ($1)", [1]);

    const count = db.execute(sql`SELECT count(*)::int AS total FROM notes`);
    await lost.end();

    expect((await count).rows).toEqual([{ total: 0 }]);
  } finally {
    await close();
  }
});
