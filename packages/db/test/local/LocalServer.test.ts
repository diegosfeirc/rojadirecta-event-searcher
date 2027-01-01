import { sql } from "drizzle-orm";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "pg";
import { afterEach, expect, vi } from "vitest";
import { ConnectionTurns } from "../../src/local/ConnectionTurns.ts";
import { LocalServer } from "../../src/local/LocalServer.ts";
import { openDatabase } from "../../src/openDatabase.ts";
import { test } from "../support/socketDatabase.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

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

test("undoes the transaction of a connection that closes, and serves the ones that wait", async ({
  url,
}) => {
  const messages = vi.spyOn(ConnectionTurns.prototype, "enqueue");
  const lost = new Client({ connectionString: url });
  const other = new Client({ connectionString: url });
  await lost.connect();
  await other.connect();
  try {
    await lost.query("CREATE TABLE notes (id int)");
    await lost.query("BEGIN");
    await lost.query("INSERT INTO notes VALUES ($1)", [1]);

    const before = messages.mock.calls.length;
    const count = other.query("SELECT count(*)::int AS total FROM notes");
    // The server has it, and it waits for the transaction to end.
    await expect
      .poll(() => messages.mock.calls.length, { timeout: 20_000 })
      .toBe(before + 1);
    await lost.end();

    expect((await count).rows).toEqual([{ total: 0 }]);
  } finally {
    await other.end();
  }
});

test("finishes undoing a transaction before it closes the data", async () => {
  const client = await PGlite.create();
  vi.spyOn(PGlite, "create").mockResolvedValueOnce(client);
  const server = await LocalServer.start({ port: 0 });
  const lost = new Client({ connectionString: server.url });
  await lost.connect();
  await lost.query("BEGIN");

  const steps: string[] = [];
  const undoing = Promise.withResolvers<undefined>();
  const exec = client.exec.bind(client);
  vi.spyOn(client, "exec").mockImplementation(async (...args) => {
    undoing.resolve(undefined);
    // Slow enough for a close that does not wait to go first.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const results = await exec(...args);
    steps.push("undone");
    return results;
  });
  const close = client.close.bind(client);
  vi.spyOn(client, "close").mockImplementation(() => {
    steps.push("closed");
    return close();
  });

  await lost.end();
  await undoing.promise;
  await server.stop();

  expect(steps).toEqual(["undone", "closed"]);
});

test("does not touch the folder when the port is taken", async ({ url }) => {
  const parent = await mkdtemp(join(tmpdir(), "local-server-"));
  const folder = join(parent, "data");
  try {
    await expect(
      LocalServer.start({ folder, port: Number(new URL(url).port) }),
    ).rejects.toThrow("EADDRINUSE");

    expect(existsSync(folder)).toBe(false);
  } finally {
    await rm(parent, { recursive: true });
  }
});

/** A port that nobody uses, to know it before the server starts. */
const findFreePort = async () => {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
};

test("serves a connection that arrives before the data is ready", async () => {
  const create = PGlite.create.bind(PGlite);
  const opening = Promise.withResolvers<undefined>();
  const connected = Promise.withResolvers<undefined>();
  vi.spyOn(PGlite, "create").mockImplementationOnce(async () => {
    opening.resolve(undefined);
    await connected.promise;
    return create();
  });
  const port = await findFreePort();
  const starting = LocalServer.start({ port });
  await opening.promise;

  const left = connect(port, "127.0.0.1");
  await once(left, "connect");
  left.destroy();
  const early = new Client({
    connectionString: `postgresql://postgres:postgres@127.0.0.1:${String(port)}/postgres`,
  });
  // The socket of the client opens now, and its first messages wait.
  const connection = early.connect();
  await once(
    (early as unknown as { connection: { stream: Socket } }).connection.stream,
    "connect",
  );
  connected.resolve(undefined);

  const server = await starting;
  try {
    await connection;
    expect((await early.query("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);
    await early.end();
  } finally {
    await server.stop();
  }
});
