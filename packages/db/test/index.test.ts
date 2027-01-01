import { expect, test, vi } from "vitest";

// The web reads the database, and must not pay for a browser it never opens.
vi.mock("playwright", () => {
  throw new Error("The entry of the database loaded playwright.");
});

test("the entry exports the stores, the connection and the cleaning, and loads without Playwright", async () => {
  const database = await import("../src/index.ts");

  expect(Object.keys(database).sort()).toEqual([
    "DEFAULT_EVENT_TTL_MS",
    "DEFAULT_RUN_TTL_MS",
    "EventStore",
    "RunStore",
    "StreamStore",
    "deleteExpired",
    "loadDatabaseConfig",
    "openDatabase",
    "runMigrations",
    "storedEventSchema",
  ]);
});
