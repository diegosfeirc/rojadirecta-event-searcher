import {
  chromium,
  type Browser,
  type BrowserContext,
  type Route,
} from "playwright";

export type RouteHandler = (route: Route) => Promise<void>;

export interface FakeSite {
  context: BrowserContext;
  /** Serves an HTML document at `url`. */
  serve: (url: string, html: string) => void;
  /** Serves `url` with custom logic, for example to delay the response. */
  serveWith: (url: string, handler: RouteHandler) => void;
  /** URLs that were requested but not served. They were aborted, never sent. */
  unservedRequests: string[];
  /** Serves `url` only after `release()` is called. */
  hold: (url: string, html: string) => { release: () => void };
  close: () => Promise<void>;
}

export const launchTestBrowser = (): Promise<Browser> =>
  chromium.launch({ headless: true });

/**
 * A browser context whose network is entirely local: it serves only what the
 * test registered and aborts every other request.
 */
export const openFakeSite = async (browser: Browser): Promise<FakeSite> => {
  const context = await browser.newContext({ viewport: null });
  const handlers = new Map<string, RouteHandler>();
  const unservedRequests: string[] = [];
  const pendingHolds: (() => void)[] = [];

  await context.route("**/*", async (route) => {
    const url = route.request().url();
    const handler = handlers.get(url);
    if (!handler) {
      unservedRequests.push(url);
      await route.abort();
      return;
    }
    await handler(route);
  });

  const serveHtml =
    (html: string): RouteHandler =>
    async (route) => {
      await route.fulfill({ contentType: "text/html", body: html });
    };

  return {
    context,
    unservedRequests,
    serve: (url, html) => handlers.set(url, serveHtml(html)),
    serveWith: (url, handler) => handlers.set(url, handler),
    hold: (url, html) => {
      const released = Promise.withResolvers<void>();
      pendingHolds.push(released.resolve);
      handlers.set(url, async (route) => {
        await released.promise;
        await serveHtml(html)(route).catch(() => undefined);
      });
      return { release: released.resolve };
    },
    close: async () => {
      pendingHolds.forEach((release) => release());
      await context.close();
    },
  };
};
