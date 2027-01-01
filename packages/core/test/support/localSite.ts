import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";

export type LocalHandler = (
  request: IncomingMessage,
  response: ServerResponse,
) => void;

export interface Answer {
  status?: number;
  type?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
}

/**
 * A real HTTP server that plays every site of a test, and a Chromium that finds
 * all of them in it. `fakeSite` cannot do this: it only covers the context that
 * it creates, and it can neither answer slowly nor see how much was downloaded.
 */
export interface LocalSite {
  browser: Browser;
  /** Answers `url`, which must be http. Any site can read it, unless `headers` say no. */
  serve: (url: string, answer: Answer) => void;
  serveHtml: (url: string, html: string) => void;
  /** Answers `url` with custom logic. Never ending the response is fine. */
  serveWith: (url: string, handler: LocalHandler) => void;
  /** Every URL requested, in order. One that is not served answers 500. */
  requestedUrls: string[];
  /** The last request of `url`. */
  requestOf: (url: string) => IncomingMessage | undefined;
  /** Resolves once `url` has been requested. */
  whenRequested: (url: string) => Promise<void>;
  /** Forgets what a test served, and ends the responses it left open. */
  reset: () => void;
  close: () => Promise<void>;
}

const HTML = "text/html; charset=utf-8";
const ANY_ORIGIN = { "access-control-allow-origin": "*" };

export const openLocalSite = async (): Promise<LocalSite> => {
  const handlers = new Map<string, LocalHandler>();
  const requests = new Map<string, IncomingMessage>();
  const waiting = new Map<string, PromiseWithResolvers<void>>();
  const requestedUrls: string[] = [];
  const arrivalOf = (url: string) => {
    const arrival = waiting.get(url) ?? Promise.withResolvers<void>();
    waiting.set(url, arrival);
    return arrival;
  };

  const server = createServer((request, response) => {
    const url = `http://${request.headers.host ?? ""}${request.url ?? ""}`;
    requestedUrls.push(url);
    requests.set(url, request);
    const handler = handlers.get(url);
    if (handler) handler(request, response);
    else response.writeHead(500, ANY_ORIGIN).end();
    arrivalOf(url).resolve();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  const browser = await chromium.launch({
    headless: true,
    args: [`--host-resolver-rules=MAP * 127.0.0.1:${port}`],
  });

  const serve: LocalSite["serve"] = (
    url,
    { status = 200, type, headers = ANY_ORIGIN, body = "" },
  ) =>
    handlers.set(url, (_request, response) => {
      response
        .writeHead(status, {
          "content-length": Buffer.byteLength(body),
          ...headers,
          ...(type === undefined ? {} : { "content-type": type }),
        })
        .end(body);
    });

  return {
    browser,
    serve,
    serveHtml: (url, html) => serve(url, { type: HTML, body: html }),
    serveWith: (url, handler) => handlers.set(url, handler),
    requestedUrls,
    requestOf: (url) => requests.get(url),
    whenRequested: (url) => arrivalOf(url).promise,
    reset: () => {
      server.closeAllConnections();
      handlers.clear();
      requests.clear();
      waiting.clear();
      requestedUrls.length = 0;
    },
    close: async () => {
      await browser.close();
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
};
