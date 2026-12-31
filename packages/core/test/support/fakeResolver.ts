import { createServer } from "node:net";

export interface FakeResolver {
  /** The `https://127.0.0.1:<port>/dns-query` template to give to a browser. */
  url: string;
  /** Settles when the first connection arrives. */
  connected: Promise<void>;
  /** How many connections arrived so far. */
  connections: () => number;
  close: () => Promise<void>;
}

/**
 * A DNS over HTTPS "resolver" that only counts who connects to it and hangs up.
 * It never answers, so no test that uses it can reach the network: a browser
 * set to it in `secure` mode cannot resolve any name.
 */
export const startFakeResolver = async (): Promise<FakeResolver> => {
  const connected = Promise.withResolvers<void>();
  let connections = 0;
  const server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.destroy();
    connections++;
    connected.resolve();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The resolver did not get a port");
  }
  return {
    url: `https://127.0.0.1:${String(address.port)}/dns-query`,
    connected: connected.promise,
    connections: () => connections,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
};
