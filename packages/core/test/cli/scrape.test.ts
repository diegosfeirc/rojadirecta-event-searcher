import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import {
  startFakeResolver,
  type FakeResolver,
} from "../support/fakeResolver.ts";

const resolvers: FakeResolver[] = [];

afterEach(async () => {
  await Promise.all(resolvers.splice(0).map((resolver) => resolver.close()));
});

const run = promisify(execFile);
const SCRAPE = fileURLToPath(
  new URL("../../src/cli/scrape.ts", import.meta.url),
);

/**
 * Runs the command in a process of its own, with exactly this environment: no
 * variable of the machine, and no .env, which only the package script loads.
 * Every case here ends before a browser opens, except the one with a fake
 * resolver, whose browser has no window and cannot reach the network.
 */
const scrape = async (args: string[], env: Record<string, string> = {}) => {
  try {
    const { stdout, stderr } = await run(process.execPath, [SCRAPE, ...args], {
      env,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code, stdout, stderr } = error as {
      code: number;
      stdout: string;
      stderr: string;
    };
    return { code, stdout, stderr };
  }
};

test("fails with the problems of an invalid configuration, without the values", async () => {
  const result = await scrape(["A - B"], {
    MINIMUM_QUALITY: "hunter2",
    SOURCES: "nope",
  });

  expect(result.code).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain(
    "ConfigError: The configuration is not valid",
  );
  expect(result.stderr).toContain("  MINIMUM_QUALITY: must be a whole number");
  expect(result.stderr).toContain("  SOURCES: must list known sources");
  expect(result.stderr).not.toContain("hunter2");
});

test("checks the configuration before the event", async () => {
  const result = await scrape([], { BROWSER_HEADLESS: "maybe" });

  expect(result.code).toBe(1);
  expect(result.stderr).toContain("BROWSER_HEADLESS: must be true or false");
  expect(result.stderr).not.toContain("Usage");
});

test("asks for the event when there is none", async () => {
  const result = await scrape([]);

  expect(result.code).toBe(1);
  expect(result.stderr).toContain("Usage:");
  expect(result.stderr).toContain('scrape "Albany - Syracuse"');
});

test.each([[""], ["   "], ["", " "]])(
  "treats the blank event %j as no event",
  async (...args) => {
    const result = await scrape(args);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Usage:");
  },
);

test("opens the browser with the settings of the environment", async () => {
  const resolver = await startFakeResolver();
  resolvers.push(resolver);

  // The site name can only be resolved through the resolver, which hangs up.
  const result = await scrape(["A - B"], {
    BROWSER_HEADLESS: "true",
    DOH_RESOLVER: resolver.url,
  });

  expect(resolver.connections()).toBeGreaterThan(0);
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("SourceUnavailableError");
});
