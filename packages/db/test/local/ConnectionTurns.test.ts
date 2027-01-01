import { PGlite } from "@electric-sql/pglite";
import { expect, test as base, vi } from "vitest";
import { ConnectionTurns } from "../../src/local/ConnectionTurns.ts";

/** A message of the protocol: its type, its length and its fields, which end in NUL. */
const message = (type: string, ...fields: string[]): Uint8Array => {
  const body = Buffer.from(fields.map((field) => `${field}\0`).join(""));
  const length = Buffer.alloc(4);
  length.writeInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), length, body]);
};

const query = (text: string) => message("Q", text);
/** The start of a query with parameters, which needs a Sync to end. Here it names no parameter types. */
const parse = (text: string) =>
  Buffer.concat([
    Buffer.from("P"),
    Buffer.from([0, 0, 0, text.length + 8]),
    Buffer.from(`\0${text}\0`),
    Buffer.from([0, 0]),
  ]);

const test = base
  // Vitest needs a destructuring pattern even when a fixture uses none.
  // eslint-disable-next-line no-empty-pattern
  .extend("client", async ({}, { onCleanup }) => {
    const client = await PGlite.create();
    onCleanup(() => client.close());
    return client;
  })
  .extend("turns", ({ client }) => new ConnectionTurns(client));

/** Closes a connection as the socket does. */
const disconnect = (turns: ConnectionTurns, connection: number) => {
  turns.clearQueueForHandler(connection);
  return turns.clearTransactionIfNeeded(connection);
};

/** Runs a query and gives the text of its answer. */
const ask = async (
  turns: ConnectionTurns,
  connection: number,
  text: string,
) => {
  let answer = "";
  await turns.enqueue(connection, query(text), (data) => {
    answer += Buffer.from(data).toString("latin1");
  });
  return answer;
};

test("answers the next connection after one that closed in the middle of a failed query", async ({
  turns,
}) => {
  await turns.enqueue(1, parse("SELECT nothing FROM nowhere"), () => undefined);

  await disconnect(turns, 1);

  expect(await ask(turns, 2, "SELECT 'hello'")).toContain("hello");
});

test("undoes a transaction once when its connection closes twice, and not the one of the next", async ({
  client,
  turns,
}) => {
  const undo = vi.spyOn(client, "exec");
  await ask(turns, 1, "CREATE TABLE notes (id int)");
  await ask(turns, 1, "BEGIN");
  const next = (async () => {
    await ask(turns, 2, "BEGIN");
    await ask(turns, 2, "INSERT INTO notes VALUES (1)");
    await ask(turns, 2, "COMMIT");
  })();

  await Promise.all([disconnect(turns, 1), disconnect(turns, 1), next]);

  expect(undo).toHaveBeenCalledExactlyOnceWith("ROLLBACK");

  expect(
    await ask(turns, 3, "SELECT 'total ' || count(*) FROM notes"),
  ).toContain("total 1");
});

test("keeps what the others were waiting for when a connection closes", async ({
  turns,
}) => {
  await ask(turns, 1, "BEGIN");
  const waiting = ask(turns, 2, "SELECT 'hello'");
  const dropped = ask(turns, 1, "SELECT 1");

  await Promise.all([
    expect(dropped).rejects.toThrow("Connection closed"),
    disconnect(turns, 1),
  ]);

  expect(await waiting).toContain("hello");
});
