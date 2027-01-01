import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ConfigError } from "@event-searcher/core";
import { describe, expect, test } from "vitest";
import {
  databaseEnvironmentSchema,
  loadDatabaseConfig,
} from "../src/config.ts";

const failureOf = (environment: NodeJS.ProcessEnv): unknown => {
  try {
    loadDatabaseConfig(environment);
  } catch (error) {
    return error;
  }
  return undefined;
};

test.each([
  "postgresql://user:secret@db.example:5432/events",
  "postgres://user:secret@db.example/events?sslmode=require",
])("takes the URL %s", (url) => {
  expect(loadDatabaseConfig({ DATABASE_URL: ` ${url} ` })).toEqual({ url });
});

test.each([undefined, "", "  "])(
  "uses the local database when the URL is %j",
  (blank) => {
    expect(loadDatabaseConfig({ DATABASE_URL: blank }).url).toContain(
      "@127.0.0.1:5433/",
    );
  },
);

test.each([
  "mysql://user:hunter2@db.example/events",
  "https://user:hunter2@db.example",
  "user:hunter2@db.example/events",
  "postgresql://",
  "hunter2",
])("rejects %s, and names the variable without its value", (url) => {
  const failure = failureOf({ DATABASE_URL: url });

  expect(failure).toBeInstanceOf(ConfigError);
  const { message, problems } = failure as ConfigError;
  expect(problems).toEqual([expect.stringMatching(/^DATABASE_URL: must be /)]);
  expect(JSON.stringify([message, problems])).not.toContain("hunter2");
});

describe(".env.example", () => {
  const example = parseEnv(
    readFileSync(new URL("../../../.env.example", import.meta.url), "utf8"),
  );

  test("has exactly the variables of the database that the schema has", () => {
    expect(
      Object.keys(example).filter((name) => name.startsWith("DATABASE_")),
    ).toEqual(Object.keys(databaseEnvironmentSchema.shape));
  });

  test("holds the default, so copying it changes nothing", () => {
    expect(loadDatabaseConfig(example)).toEqual(loadDatabaseConfig({}));
  });
});
