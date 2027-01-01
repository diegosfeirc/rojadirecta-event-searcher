import type { PGlite } from "@electric-sql/pglite";
import type { PGLiteSocketHandlerOptions } from "@electric-sql/pglite-socket";

type SocketQueue = PGLiteSocketHandlerOptions["queryQueue"];

/** One message of the Postgres protocol, waiting for its turn. */
interface Message {
  connection: number;
  bytes: Uint8Array;
  onData: (data: Uint8Array) => void;
  resolve: (sentBytes: number) => void;
  reject: (error: Error) => void;
}

/** The types of message that end a query: `Query`, `Sync` and `Terminate`. */
const LAST_MESSAGES = new Set(
  ["Q", "S", "X"].map((type) => type.charCodeAt(0)),
);

/** A `Sync` alone. After an error, Postgres ignores everything until one arrives. */
const SYNC = Uint8Array.of("S".charCodeAt(0), 0, 0, 0, 4);

/**
 * Shares the only session of PGlite among several connections, one at a time.
 *
 * A query with parameters is several messages (`Parse`, `Bind`, `Execute`...).
 * The queue of `pglite-socket` gives the turn to another connection between
 * them, so two processes that write at once break each other's queries. Here a
 * connection keeps the turn until its query, and its transaction, ends.
 */
export class ConnectionTurns implements Pick<SocketQueue, keyof SocketQueue> {
  private readonly client: PGlite;
  private waiting: Message[] = [];
  /** The connection that is in the middle of a query or a transaction. */
  private owner: number | undefined;
  /** Ends when no message can run. Absent when none is running. */
  private running: Promise<void> | undefined;
  /** What is being undone, by connection. */
  private readonly cleanups = new Map<number, Promise<void>>();

  constructor(client: PGlite) {
    this.client = client;
  }

  /** Runs a message when its connection gets the turn. Gives the size of the answer. */
  enqueue(
    connection: number,
    bytes: Uint8Array,
    onData: (data: Uint8Array) => void,
  ): Promise<number> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ connection, bytes, onData, resolve, reject });
      this.runWaiting();
    });
  }

  getQueueLength(): number {
    return this.waiting.length;
  }

  /** Forgets what a closed connection still had to run. */
  clearQueueForHandler(connection: number): void {
    const dropped = this.waiting.filter((it) => it.connection === connection);
    this.waiting = this.waiting.filter((it) => it.connection !== connection);
    for (const { reject } of dropped) reject(new Error("Connection closed."));
  }

  /**
   * Undoes what a closed connection left halfway, and passes the turn. A socket
   * that fails and then closes asks for it twice: both share one cleanup, or
   * the late one could undo the transaction of the next connection.
   */
  clearTransactionIfNeeded(connection: number): Promise<void> {
    const cleanup =
      this.cleanups.get(connection) ??
      this.undo(connection).finally(() => this.cleanups.delete(connection));
    this.cleanups.set(connection, cleanup);
    return cleanup;
  }

  /** Ends when no closed connection has anything left to undo. */
  async cleaned(): Promise<void> {
    await Promise.allSettled(this.cleanups.values());
  }

  private async undo(connection: number): Promise<void> {
    // Its last message may be running, and end its turn on its own. If it does
    // not, nobody else can run until the owner changes below.
    await this.running;
    if (this.owner !== connection) return;
    await this.client.runExclusive(() =>
      this.client.execProtocolRaw(SYNC, { syncToFs: false }),
    );
    // Checked after each step: it must never undo the work of another one.
    if (this.owner !== connection) return;
    if (this.client.isInTransaction()) await this.client.exec("ROLLBACK");
    if (this.owner !== connection) return;
    this.owner = undefined;
    this.runWaiting();
  }

  private runWaiting(): void {
    this.running ??= this.runAll();
  }

  private async runAll(): Promise<void> {
    // Not at once, so that `running` is already set when the loop ends.
    await Promise.resolve();
    for (let next = this.takeNext(); next; next = this.takeNext()) {
      await this.run(next);
    }
    // In the same step as the last look at the list, so no message is missed.
    this.running = undefined;
  }

  /** The oldest message, only of the owner while there is one. */
  private takeNext(): Message | undefined {
    const index = this.waiting.findIndex(
      ({ connection }) => (this.owner ?? connection) === connection,
    );
    return index === -1 ? undefined : this.waiting.splice(index, 1)[0];
  }

  private async run({
    connection,
    bytes,
    onData,
    resolve,
    reject,
  }: Message): Promise<void> {
    this.owner = connection;
    let sentBytes = 0;
    try {
      await this.client.runExclusive(() =>
        this.client.execProtocolRawStream(bytes, {
          onRawData: (data) => {
            sentBytes += data.length;
            onData(data);
          },
        }),
      );
      // The first message of a connection has no type: it starts with its
      // length, whose first byte is 0.
      const type = bytes[0] ?? 0;
      const isLast = type === 0 || LAST_MESSAGES.has(type);
      if (isLast && !this.client.isInTransaction()) this.owner = undefined;
      resolve(sentBytes);
    } catch (error) {
      // The connection closes after this, which passes the turn.
      reject(error as Error);
    }
  }
}
