import { expect } from "vitest";
import { deleteExpired } from "../src/deleteExpired.ts";
import { EventStore } from "../src/events/EventStore.ts";
import { eventSources, sourceRuns, streams } from "../src/schema.ts";
import { StreamStore } from "../src/streams/StreamStore.ts";
import {
  buildEvent,
  buildStream,
  DAY,
  NOW,
  okRun,
} from "./support/domainFixtures.ts";
import { test } from "./support/testDatabase.ts";

const HOUR_MS = 60 * 60_000;
const after = (instant: Date, ms: number) => new Date(instant.getTime() + ms);

test("deletes an event with its streams once 48 hours have passed since its start", async ({
  db,
}) => {
  const event = buildEvent();
  const events = new EventStore(db);
  await events.save(
    { events: [event], runs: [okRun("site-a")] },
    { range: DAY, now: NOW },
  );
  const [stored] = await events.list(DAY);
  await new StreamStore(db).save(
    stored!.id,
    { streams: [buildStream()], runs: [] },
    { now: NOW },
  );
  const limit = after(event.startsAt, 48 * HOUR_MS);

  expect(await deleteExpired(db, { now: limit })).toEqual({
    events: 0,
    runs: 0,
  });
  expect(await db.$count(streams)).toBe(1);

  expect(await deleteExpired(db, { now: after(limit, 1) })).toEqual({
    events: 1,
    runs: 0,
  });
  expect(await db.$count(streams)).toBe(0);
  expect(await db.$count(eventSources)).toBe(0);
});

test("deletes a run after 7 days", async ({ db }) => {
  await new EventStore(db).save(
    { events: [], runs: [okRun("site-a")] },
    { range: DAY, now: NOW },
  );
  const limit = after(NOW, 7 * 24 * HOUR_MS);

  expect(await deleteExpired(db, { now: limit })).toMatchObject({ runs: 0 });
  expect(await deleteExpired(db, { now: after(limit, 1) })).toMatchObject({
    runs: 1,
  });
  expect(await db.$count(sourceRuns)).toBe(0);
});

test("takes other limits", async ({ db }) => {
  await new EventStore(db).save(
    { events: [buildEvent()], runs: [okRun("site-a")] },
    { range: DAY, now: NOW },
  );

  expect(
    await deleteExpired(db, {
      now: after(buildEvent().startsAt, 2),
      eventTtlMs: 1,
      runTtlMs: 1,
    }),
  ).toEqual({ events: 1, runs: 1 });
});
