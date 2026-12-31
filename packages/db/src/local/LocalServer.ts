import { once } from "node:events";
import { createServer, type AddressInfo, type Server } from "node:net";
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
  private readonly client: PGlite;
  private readonly server: Server;
  private readonly connections = new Set<PGLiteSocketHandler>();

  private constructor(client: PGlite) {
    this.client = client;
    // The type has private members, so only its own class fits it.
    const queryQueue = new ConnectionTurns(
      client,
    ) as unknown as PGLiteSocketHandlerOptions["queryQueue"];
    this.server = createServer((socket) => {
      const connection = new PGLiteSocketHandler({
        queryQueue,
        closeOnDetach: true,
      });
      const forget = () => this.connections.delete(connection);
      connection.addEventListener("close", forget);
      connection.addEventListener("error", forget);
      this.connections.add(connection);
      void connection.attach(socket);
    });
  }

  /**
   * @param folder where the data stays, or nothing to keep it in memory
   * @param port 0 for any that is free
   */
  static async start({
    folder,
    port,
  }: {
    folder?: string;
    port: number;
  }): Promise<LocalServer> {
    const client = await PGlite.create(folder);
    const local = new LocalServer(client);
    try {
      local.server.listen(port, "127.0.0.1");
      await once(local.server, "listening"); // rejects if the port is taken
    } catch (error) {
      await client.close();
      throw error;
    }
    return local;
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `postgresql://postgres:postgres@127.0.0.1:${String(port)}/postgres`;
  }

  /** Closes every connection and saves the data. */
  async stop(): Promise<void> {
    const closed = once(this.server, "close");
    this.server.close();
    await Promise.all([...this.connections].map((it) => it.detach(true)));
    await closed;
    await this.client.close();
  }
}
