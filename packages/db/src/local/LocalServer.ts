import { once } from "node:events";
import {
  createServer,
  type AddressInfo,
  type Server,
  type Socket,
} from "node:net";
import { PGlite } from "@electric-sql/pglite";
import {
  PGLiteSocketHandler,
  type PGLiteSocketHandlerOptions,
} from "@electric-sql/pglite-socket";
import { ConnectionTurns } from "./ConnectionTurns.ts";

/**
 * A Postgres for development, without installing one: PGlite served by the
 * network, so that several processes can use it. Never for production: it runs
 * one query at a time and anyone on this machine can connect.
 */
export class LocalServer {
  private readonly server: Server;
  private readonly client: PGlite;
  private readonly turns: ConnectionTurns;
  private readonly connections = new Set<PGLiteSocketHandler>();

  private constructor(server: Server, client: PGlite) {
    this.server = server;
    this.client = client;
    this.turns = new ConnectionTurns(client);
  }

  /**
   * @param folder where the data stays, or nothing to keep it in memory
   * @param port 0 for any that is free
   * @throws Error when the port is taken, without touching the folder
   */
  static async start({
    folder,
    port,
  }: {
    folder?: string;
    port: number;
  }): Promise<LocalServer> {
    const ready = Promise.withResolvers<LocalServer>();
    const server = createServer((socket) => {
      // A socket that fails while it waits would end the process.
      socket.on("error", () => socket.destroy());
      // What it sends meanwhile stays in the socket until somebody reads it.
      ready.promise.then(
        (local) => local.accept(socket),
        () => socket.destroy(),
      );
    });
    server.listen(port, "127.0.0.1");
    await once(server, "listening"); // rejects if the port is taken

    // Only now: two processes with the same folder open would break its data,
    // and the port is what tells that another one is already running.
    try {
      const local = new LocalServer(server, await PGlite.create(folder));
      ready.resolve(local);
      return local;
    } catch (error) {
      ready.promise.catch(() => undefined); // when nobody is waiting for it
      ready.reject(error);
      server.close();
      throw error;
    }
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `postgresql://postgres:postgres@127.0.0.1:${String(port)}/postgres`;
  }

  /** Closes every connection, undoes what they left halfway and saves the data. */
  async stop(): Promise<void> {
    const closed = once(this.server, "close");
    this.server.close();
    await Promise.all([...this.connections].map((it) => it.detach(true)));
    await closed;
    // The ones that had just closed on their own are not in the list any more.
    await this.turns.cleaned();
    await this.client.close();
  }

  private accept(socket: Socket): void {
    if (socket.destroyed) return; // it left while it waited
    const connection = new PGLiteSocketHandler({
      // The type has private members, so only its own class fits it.
      queryQueue: this
        .turns as unknown as PGLiteSocketHandlerOptions["queryQueue"],
      closeOnDetach: true,
    });
    const forget = () => this.connections.delete(connection);
    connection.addEventListener("close", forget);
    connection.addEventListener("error", forget);
    this.connections.add(connection);
    void connection.attach(socket);
  }
}
