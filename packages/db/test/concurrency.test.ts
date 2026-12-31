import type { SportsEvent } from "@event-searcher/core";
import { eq, sql } from "drizzle-orm";
import { describe, expect } from "vitest";
import { deleteExpired } from "../src/deleteExpired.ts";
import { EventStore } from "../src/events/EventStore.ts";
import { lockEvents } from "../src/events/lockEvents.ts";
import { events, eventSources, type Database } from "../src/schema.ts";
import { StreamStore } from "../src/streams/StreamStore.ts";
import {
  at,
  buildEvent,
  buildOtherEvent,
  buildStream,
  DAY,
  NOW,
  okRun,
  refs,
} from "./support/domainFixtures.ts";
import { SERVER_URL, test } from "./support/postgresDatabase.ts";
import { expectConsistent } from "./support/rows.ts";

const RUNS = [okRun("site-a"), okRun("site-b")];

const saveEvents = (db: Database, answer: SportsEvent[]) =>
  new EventStore(db).save(
    { events: answer, runs: RUNS },
    { range: DAY, now: NOW },
  );

const saveStreams = (db: Database, eventId: string) =>
  new StreamStore(db).save(
    eventId,
    {
      streams: [
        buildStream({ url: "https://a.test/live.m3u8" }),
        buildStream({ url: "https://b.test/live.m3u8", sourceId: "site-b" }),
      ],
      runs: RUNS,
    },
    { now: NOW },
  );

/** Waits until that many transactions of the database are waiting for a lock. */
const waitForBlocked = async (db: Database, count: number) => {
  await expect
    .poll(
      async () =>
        await db.$count(
          sql`pg_stat_activity`,
          sql`datname = current_database() AND wait_event_type = 'Lock'`,
        ),
      { timeout: 20_000 },
    )
    .toBe(count);
};

// CI must have a server, so there it fails instead of being skipped.
describe.skipIf(!SERVER_URL && !process.env.CI)("with a real Postgres", () => {
  test("saves of events and the cleaning wait for each other", async ({
    db,
  }) => {
    let waiting: Promise<unknown> | undefined;
    await db.transaction(async (tx) => {
      await lockEvents(tx);
      waiting = Promise.all([
        saveEvents(db, [buildEvent()]),
        saveEvents(db, [buildEvent()]),
        deleteExpired(db, { now: NOW }),
      ]);
      await waitForBlocked(db, 3);
    });
    await waiting;

    // Without the lock both saves would insert the same match.
    expect(await db.$count(events)).toBe(1);
  });

  test("a save of streams waits for the change of its event, and then drops what left", async ({
    db,
  }) => {
    await saveEvents(db, [
      buildEvent({ sources: refs("site-a:1", "site-b:1") }),
    ]);
    const [event] = await new EventStore(db).list(DAY);

    let waiting: Promise<unknown> | undefined;
    await db.transaction(async (tx) => {
      // What a save of events does when it withdraws a reference.
      await tx.select().from(events).for("update");
      await tx.delete(eventSources).where(eq(eventSources.sourceId, "site-b"));
      waiting = saveStreams(db, event!.id);
      await waitForBlocked(db, 1);
    });
    await waiting;

    expect(await new StreamStore(db).list(event!.id)).toMatchObject([
      { sourceId: "site-a" },
    ]);
    await expectConsistent(db);
  });

  test("a merge waits for the streams of the event that goes, and moves them too", async ({
    db,
  }) => {
    // Their times are too far apart to be taken for the same match.
    await saveEvents(db, [
      buildEvent(),
      buildEvent({ startsAt: at("17:00"), sources: refs("site-b:1") }),
    ]);
    const stored = await new EventStore(db).list(DAY);
    // Both were created at once, so the one that stays is the first by its id.
    const [stays, goes] = stored.sort((a, b) => (a.id < b.id ? -1 : 1));

    let waiting: Promise<unknown> | undefined;
    await db.transaction(async (tx) => {
      await saveStreams(tx, goes!.id);
      waiting = saveEvents(db, [
        buildEvent({ sources: refs("site-a:1", "site-b:1") }),
      ]);
      await waitForBlocked(db, 1);
    });
    await waiting;

    expect(await new EventStore(db).list(DAY)).toMatchObject([
      { id: stays!.id },
    ]);
    expect(await new StreamStore(db).list(stays!.id)).toHaveLength(1);
    await expectConsistent(db);
  });

  test("everything at once ends without errors and with consistent data", async ({
    db,
  }) => {
    // One match, then two, then one that moved, so each save merges, divides,
    // withdraws and replaces what the others left.
    const answers = [
      [
        buildEvent({ sources: refs("site-a:1", "site-b:1") }),
        buildOtherEvent(),
      ],
      [
        buildEvent({ sources: refs("site-a:1") }),
        buildOtherEvent({ sources: refs("site-b:1") }),
      ],
      [
        buildEvent({
          startsAt: at("15:15"),
          sources: refs("site-b:2", "site-a:1"),
        }),
        buildEvent({ startsAt: at("20:00"), sources: refs("site-a:2") }),
      ],
    ];
    await saveEvents(db, answers[0]!);

    const saveAllEvents = async (first: number) => {
      for (let round = 0; round < 30; round++) {
        await saveEvents(db, answers[(first + round) % answers.length]!);
      }
    };
    const saveAllStreams = async () => {
      for (let round = 0; round < 30; round++) {
        for (const { id } of await new EventStore(db).list(DAY)) {
          await saveStreams(db, id);
        }
      }
    };
    const clean = async () => {
      for (let round = 0; round < 30; round++) {
        // Two days after 15:10, so only the matches of 15:00 are too old.
        await deleteExpired(db, { now: new Date("2026-12-14T15:10:00Z") });
      }
    };
    await Promise.all([
      saveAllEvents(0),
      saveAllEvents(1),
      saveAllStreams(),
      saveAllStreams(),
      clean(),
    ]);

    await expectConsistent(db);
  });
});
