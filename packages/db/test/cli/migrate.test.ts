import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { openDatabase } from "../../src/openDatabase.ts";
import { test } from "../support/socketDatabase.ts";

const COMMAND = fileURLToPath(
  new URL("../../src/cli/migrate.ts", import.meta.url),
);

/** Runs the command as its script does, with that database. */
const migrate = (url: string) =>
  new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [COMMAND],
      { env: { PATH: process.env.PATH, DATABASE_URL: url } },
      (error, stdout, stderr) =>
        resolve({
          code: error ? Number(error.code) : 0,
          output: stdout + stderr,
        }),
    );
  });

test("creates the tables, and does nothing the second time", async ({
  url,
}) => {
  for (let run = 0; run < 2; run++) {
    expect(await migrate(url)).toMatchObject({
      code: 0,
      output: expect.stringContaining("up to date") as string,
    });
  }

  const { db, close } = openDatabase(url);
  try {
    const { rows } = await db.execute(
      sql`SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    expect(rows).toEqual([{ tables: 5 }]);
  } finally {
    await close();
  }
});

test.for([
  // Port 1 of this machine: nothing listens there.
  ["the database does not answer", "postgresql://me:hunter2@127.0.0.1:1/x"],
  ["the variable is not valid", "mysql://me:hunter2@127.0.0.1/x"],
] as const)(
  "fails with a reason and without the password when %s",
  async ([, url]) => {
    const { code, output } = await migrate(url);

    expect(code).toBe(1);
    expect(output).toMatch(/ECONNREFUSED|DATABASE_URL: must be/);
    expect(output).not.toContain("hunter2");
  },
);
