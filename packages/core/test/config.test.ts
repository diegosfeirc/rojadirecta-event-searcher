import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  DEFAULT_SOURCE_URLS,
  environmentSchema,
  KNOWN_SOURCES,
  loadConfig,
} from "../src/config.ts";
import { ConfigError } from "../src/errors.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The problems that loadConfig reports for `environment`, or none. */
const problemsOf = (environment: NodeJS.ProcessEnv): readonly string[] => {
  try {
    loadConfig(environment);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  return [];
};

const variablesOf = (environment: NodeJS.ProcessEnv) =>
  problemsOf(environment).map((problem) => problem.split(":")[0]);

test("uses the current behavior when nothing is set", () => {
  expect(loadConfig({})).toEqual({
    headless: false,
    dohResolver: undefined,
    minimumQuality: 720,
    linkTimeoutMs: 10_000,
    playTimeoutMs: 15_000,
    sources: ["rojadirecta"],
    sourceTimeoutMs: 30_000,
    sourceConcurrency: 4,
    sourceUrls: DEFAULT_SOURCE_URLS,
  });
});

test.each([
  "https://1.1.1.1/dns-query",
  "https://dns.google/dns-query{?dns}",
  "https://cloudflare-dns.com/dns-query",
])("accepts the resolver %s", (dohResolver) => {
  expect(loadConfig({ DOH_RESOLVER: dohResolver }).dohResolver).toBe(
    dohResolver,
  );
});

test("converts every variable", () => {
  expect(
    loadConfig({
      BROWSER_HEADLESS: "true",
      DOH_RESOLVER: "https://dns.example/dns-query{?dns}",
      MINIMUM_QUALITY: "1080",
      LINK_TIMEOUT_MS: "5000",
      PLAY_TIMEOUT_MS: "20000",
      SOURCES: "rojadirecta,stream2watch",
      SOURCE_TIMEOUT_MS: "60000",
      SOURCE_CONCURRENCY: "8",
      ROJADIRECTA_URLS: "https://a.example/, https://b.example/",
    }),
  ).toEqual({
    headless: true,
    dohResolver: "https://dns.example/dns-query{?dns}",
    minimumQuality: 1080,
    linkTimeoutMs: 5_000,
    playTimeoutMs: 20_000,
    sources: ["rojadirecta", "stream2watch"],
    sourceTimeoutMs: 60_000,
    sourceConcurrency: 8,
    sourceUrls: {
      ...DEFAULT_SOURCE_URLS,
      rojadirecta: ["https://a.example/", "https://b.example/"],
    },
  });
});

test("accepts the scheme of a source URL in any case", () => {
  const url = "HTTPS://example.test/";

  expect(loadConfig({ ROJADIRECTA_URLS: url }).sourceUrls.rojadirecta).toEqual([
    url,
  ]);
});

test("reads only the environment it receives", () => {
  vi.stubEnv("MINIMUM_QUALITY", "1");

  expect(loadConfig({}).minimumQuality).toBe(720);
});

test.each(["", "  "])("treats the value %j as not set", (blank) => {
  const environment = {
    BROWSER_HEADLESS: blank,
    DOH_RESOLVER: blank,
    MINIMUM_QUALITY: blank,
    LINK_TIMEOUT_MS: blank,
    PLAY_TIMEOUT_MS: blank,
    SOURCES: blank,
    SOURCE_TIMEOUT_MS: blank,
    SOURCE_CONCURRENCY: blank,
    ROJADIRECTA_URLS: blank,
    STREAM2WATCH_URLS: blank,
    RUSTICOTV_URLS: blank,
    FUTBOLPARATODOSTV_URLS: blank,
    FUTBOLPARAPOBRES_URLS: blank,
    TARJETAROJATV_URLS: blank,
    BATMANSTREAM_URLS: blank,
    TIROALPALO_URLS: blank,
  };

  expect(loadConfig(environment)).toEqual(loadConfig({}));
});

test("ignores the variables it does not know", () => {
  expect(loadConfig({ PATH: "/bin", HOME: "/home/x" })).toEqual(loadConfig({}));
});

test("trims spaces around a value", () => {
  expect(
    loadConfig({ MINIMUM_QUALITY: " 480 ", BROWSER_HEADLESS: " true " }),
  ).toMatchObject({ minimumQuality: 480, headless: true });
});

test.each([
  ["BROWSER_HEADLESS", "yes"],
  ["BROWSER_HEADLESS", "1"],
  ["MINIMUM_QUALITY", "abc"],
  ["MINIMUM_QUALITY", "1.5"],
  ["MINIMUM_QUALITY", "0"],
  ["MINIMUM_QUALITY", "-3"],
  ["MINIMUM_QUALITY", "Infinity"],
  ["MINIMUM_QUALITY", "1e3"],
  ["MINIMUM_QUALITY", "99999999999999999999"],
  ["LINK_TIMEOUT_MS", "0"],
  ["LINK_TIMEOUT_MS", "2147483648"],
  ["LINK_TIMEOUT_MS", "abc"],
  ["PLAY_TIMEOUT_MS", "-1"],
  ["PLAY_TIMEOUT_MS", "99999999999999999999"],
  ["SOURCE_TIMEOUT_MS", "2147483648"],
  ["SOURCE_CONCURRENCY", "0"],
  ["SOURCE_CONCURRENCY", "2.5"],
  ["DOH_RESOLVER", "http://1.1.1.1/dns-query"],
  ["DOH_RESOLVER", "https://"],
  ["DOH_RESOLVER", "https:1.1.1.1"],
  ["DOH_RESOLVER", "https://a.example/dns-query https://b.example/dns-query"],
  ["DOH_RESOLVER", "not a url"],
  ["DOH_RESOLVER", "https://127.0.0.1:8053/{dns"],
  ["DOH_RESOLVER", "https://dns.example/dns-query{?dns"],
  ["DOH_RESOLVER", "https://dns.example/dns-query}"],
  ["DOH_RESOLVER", "https://dns.example/{?dns}/dns-query"],
  ["DOH_RESOLVER", "https://dns.example/dns-query{?dns}{?dns}"],
  ["SOURCES", "rojadirecta-typo"],
  ["SOURCES", "rojadirecta,other,another"],
  ["SOURCES", "rojadirecta,rojadirecta"],
  ["SOURCES", "rojadirecta,,rojadirecta"],
  ["SOURCES", "rojadirecta,"],
  ["SOURCES", ","],
  ["ROJADIRECTA_URLS", "ftp://example.test/"],
  ["ROJADIRECTA_URLS", "not-a-url"],
  ["ROJADIRECTA_URLS", "https://a.test/,https://a.test/"],
  ["ROJADIRECTA_URLS", "https://a.test/,"],
])("rejects %s=%j with a single problem about that variable", (name, value) => {
  const problems = problemsOf({ [name]: value });

  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(new RegExp(`^${name}: .+`));
});

test("accepts the limits of the allowed range", () => {
  expect(
    loadConfig({
      MINIMUM_QUALITY: "1",
      LINK_TIMEOUT_MS: "1",
      PLAY_TIMEOUT_MS: "2147483647",
      SOURCE_CONCURRENCY: "1",
    }),
  ).toMatchObject({
    minimumQuality: 1,
    linkTimeoutMs: 1,
    playTimeoutMs: 2_147_483_647,
    sourceConcurrency: 1,
  });
});

test("reports every invalid variable in one error, in a fixed order", () => {
  const environment = {
    SOURCES: "nope",
    MINIMUM_QUALITY: "abc",
    BROWSER_HEADLESS: "maybe",
  };

  expect(variablesOf(environment)).toEqual([
    "BROWSER_HEADLESS",
    "MINIMUM_QUALITY",
    "SOURCES",
  ]);
});

test("explains each rule in words", () => {
  expect(problemsOf({ MINIMUM_QUALITY: "abc", SOURCES: "x" })).toEqual([
    "MINIMUM_QUALITY: must be a whole number, 1 or more",
    `SOURCES: must list known sources (${KNOWN_SOURCES.join(", ")}), separated by commas, without repeating any`,
  ]);
});

test("never shows the value of a variable", () => {
  const secret = "https://user:hunter2@dns.example/dns-query extra";
  let failure: unknown;
  try {
    loadConfig({ DOH_RESOLVER: secret, MINIMUM_QUALITY: "hunter2" });
  } catch (error) {
    failure = error;
  }

  expect(failure).toBeInstanceOf(ConfigError);
  const shown = JSON.stringify([
    (failure as ConfigError).message,
    (failure as ConfigError).problems,
  ]);
  expect(shown).not.toContain("hunter2");
});

describe(".env.example", () => {
  const example = parseEnv(
    readFileSync(new URL("../../../.env.example", import.meta.url), "utf8"),
  );

  // The ones of the database belong to packages/db, which has its own test.
  test("has exactly the variables of the schema", () => {
    expect(
      Object.keys(example)
        .filter((name) => !name.startsWith("DATABASE_"))
        .sort(),
    ).toEqual(Object.keys(environmentSchema.shape).sort());
  });

  test("holds the defaults, so copying it changes nothing", () => {
    expect(loadConfig(example)).toEqual(loadConfig({}));
  });
});
