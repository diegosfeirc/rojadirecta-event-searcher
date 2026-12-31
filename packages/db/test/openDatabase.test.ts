import { expect } from "vitest";
import { EventStore } from "../src/events/EventStore.ts";
import { openDatabase } from "../src/openDatabase.ts";
import { runMigrations } from "../src/runMigrations.ts";
import { StreamStore } from "../src/streams/StreamStore.ts";
import {
  buildEvent,
  buildStream,
  DAY,
  NOW,
  okRun,
} from "./support/domainFixtures.ts";
import { test } from "./support/socketDatabase.ts";

test("migrates twice, saves and reads by the network", async ({ url }) => {
  const { db, close } = openDatabase(url);
  try {
    await runMigrations(db);
    await runMigrations(db);

    const events = new EventStore(db);
    const event = buildEvent();
    await events.save(
      { events: [event], runs: [okRun("site-a")] },
      { range: DAY, now: NOW },
    );
    const [stored] = await events.list(DAY);
    const streams = new StreamStore(db);
    const stream = buildStream({ quality: 720, latencyMs: 0.5 });
    await streams.save(
      stored!.id,
      { streams: [stream], runs: [okRun("site-a")] },
      { now: NOW },
    );

    expect(stored).toEqual({ ...event, id: stored!.id });
    expect(await streams.list(stored!.id)).toEqual([stream]);
  } finally {
    await close();
  }
});
