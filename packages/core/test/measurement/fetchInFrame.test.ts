import { randomBytes } from "node:crypto";
import { expect } from "vitest";
import { fetchInFrame } from "../../src/measurement/fetchInFrame.ts";
import { GATED_LIMIT_MS } from "../support/limits.ts";
import { test } from "../support/localSiteTest.ts";
import { htmlPage } from "../support/pages.ts";

const PLAYER = "http://player.test/";
const FILE = "http://cdn.test/file";
const KB = 1024;
const LIMITS = { maxBytes: 256 * KB, timeoutMs: GATED_LIMIT_MS };

test("gives the whole answer when it is small, whatever its status", async ({
  site,
  page,
}) => {
  site.serveHtml(PLAYER, htmlPage());
  const body = randomBytes(10 * KB);
  site.serve(FILE, { status: 404, body });
  await page.goto(PLAYER);

  const response = await fetchInFrame(page.mainFrame(), FILE, LIMITS);

  expect(response).toMatchObject({ url: FILE, status: 404, truncated: false });
  expect(Buffer.from(response.bytes).equals(body)).toBe(true);
  expect(response.firstByteAgoMs).toBeGreaterThanOrEqual(0);
  expect(site.requestOf(FILE)?.headers.referer).toBe(PLAYER);
});

test("stops the download at the limit", async ({ site, page }) => {
  site.serveHtml(PLAYER, htmlPage());
  const total = 64 * 1024 * KB;
  let sent = 0;
  const closed = Promise.withResolvers<void>();
  site.serveWith(FILE, (_request, response) => {
    response.writeHead(200, { "access-control-allow-origin": "*" });
    const chunk = Buffer.alloc(64 * KB, 1);
    const send = () => {
      if (sent >= total) return;
      response.write(chunk, (error) => {
        if (error) return; // the download was cut
        sent += chunk.length;
        send();
      });
    };
    response.on("close", closed.resolve);
    send();
  });
  await page.goto(PLAYER);

  const response = await fetchInFrame(page.mainFrame(), FILE, LIMITS);
  await closed.promise;

  expect(response.bytes).toHaveLength(LIMITS.maxBytes);
  expect(response.truncated).toBe(true);
  // The buffers of the system take some more than the limit.
  expect(sent).toBeLessThan(total);
});

test("knows that an answer as big as the limit is whole", async ({
  site,
  page,
}) => {
  site.serveHtml(PLAYER, htmlPage());
  site.serve(FILE, { body: randomBytes(LIMITS.maxBytes) });
  await page.goto(PLAYER);

  const response = await fetchInFrame(page.mainFrame(), FILE, LIMITS);

  expect(response.bytes).toHaveLength(LIMITS.maxBytes);
  expect(response.truncated).toBe(false);
});

test("keeps what arrived when the time runs out", async ({ site, page }) => {
  site.serveHtml(PLAYER, htmlPage());
  site.serveWith(FILE, (_request, response) => {
    response.writeHead(200, { "access-control-allow-origin": "*" });
    response.write("some bytes");
  });
  await page.goto(PLAYER);

  const response = await fetchInFrame(page.mainFrame(), FILE, {
    ...LIMITS,
    timeoutMs: 2_000,
  });

  expect(Buffer.from(response.bytes).toString()).toBe("some bytes");
  expect(response.truncated).toBe(true);
});

test("asks only for the range, when there is one", async ({ site, page }) => {
  site.serveHtml(PLAYER, htmlPage());
  site.serve(FILE, { status: 206, body: "part" });
  await page.goto(PLAYER);

  await fetchInFrame(page.mainFrame(), FILE, {
    ...LIMITS,
    range: { offset: 500, length: 1000 },
  });

  expect(site.requestOf(FILE)?.method).toBe("GET");
  expect(site.requestOf(FILE)?.headers.range).toBe("bytes=500-1499");
});

test("rejects when the time runs out without an answer, or CORS forbids it", async ({
  site,
  page,
}) => {
  site.serveHtml(PLAYER, htmlPage());
  site.serveWith(FILE, () => undefined);
  site.serve("http://cdn.test/private", { headers: {}, body: "secret" });
  await page.goto(PLAYER);
  const frame = page.mainFrame();

  await expect(
    fetchInFrame(frame, FILE, { ...LIMITS, timeoutMs: 100 }),
  ).rejects.toThrow("no answer within 100 ms");
  await expect(
    fetchInFrame(frame, "http://cdn.test/private", LIMITS),
  ).rejects.toThrow("Failed to fetch");
});
