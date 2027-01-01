import { rankStreams, type SourceRun } from "@event-searcher/core";
import { expect } from "vitest";
import { insertRuns } from "../../src/runs/insertRuns.ts";
import { registerSources } from "../../src/runs/registerSources.ts";
import { sourceRuns } from "../../src/schema.ts";
import { RunStore } from "../../src/runs/RunStore.ts";
import {
  at,
  buildStream,
  failedRun,
  okRun,
} from "../support/domainFixtures.ts";
import { test } from "../support/testDatabase.ts";

test("counts how each source did since an instant, of both kinds of run", async ({
  db,
}) => {
  await registerSources(db, ["site-a", "site-b", "site-c"]);
  await insertRuns(db, [failedRun("site-a"), okRun("site-c")], {
    kind: "events",
    ranAt: at("09:59"),
  });
  await insertRuns(db, [okRun("site-a"), failedRun("site-b")], {
    kind: "events",
    ranAt: at("10:00"),
  });
  await insertRuns(db, [okRun("site-a"), failedRun("site-a")], {
    kind: "streams",
    ranAt: at("11:00"),
  });

  const histories = await new RunStore(db).histories(at("10:00"));

  expect(histories).toEqual(
    new Map([
      ["site-a", { ok: 2, failed: 1 }],
      ["site-b", { ok: 0, failed: 1 }],
    ]),
  );
  expect(
    rankStreams(
      [
        buildStream({ sourceId: "site-b" }),
        buildStream({ sourceId: "site-a" }),
      ],
      { histories },
    )[0]?.sourceId,
  ).toBe("site-a");
});

test("has no history without runs", async ({ db }) => {
  expect(await new RunStore(db).histories(at("10:00"))).toEqual(new Map());
});

test("saves an error that quotes a NUL character, which Postgres refuses", async ({
  db,
}) => {
  await registerSources(db, ["site-a"]);
  const run: SourceRun = {
    sourceId: "site-a",
    durationMs: 1,
    status: "failed",
    error: new Error('Unexpected "\0" in the page.'),
  };

  await insertRuns(db, [run], { kind: "events", ranAt: at("10:00") });

  expect(await db.select().from(sourceRuns)).toMatchObject([
    { error: 'Unexpected "" in the page.' },
  ]);
});
