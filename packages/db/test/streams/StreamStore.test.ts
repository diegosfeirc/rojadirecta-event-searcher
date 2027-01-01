import {
  createEventId,
  rankStreams,
  type SourceRun,
  type SportsEvent,
  type Stream,
} from "@event-searcher/core";
import { describe, expect } from "vitest";
import { EventStore } from "../../src/events/EventStore.ts";
import { sourceRuns, streams, type Database } from "../../src/schema.ts";
import { StreamStore } from "../../src/streams/StreamStore.ts";
import {
  at,
  buildEvent,
  buildOtherEvent,
  buildStream,
  DAY,
  failedRun,
  NOW,
  okRun,
  refs,
} from "../support/domainFixtures.ts";
import { expectConsistent, readRows } from "../support/rows.ts";
import { test } from "../support/testDatabase.ts";

const A = "https://a.test/live.m3u8";
const A2 = "https://a.test/other.m3u8";
const B = "https://b.test/live.m3u8";

/** Saves the only event of the day, listed by two sources, and gives its id. */
const saveEvent = async (
  db: Database,
  event: SportsEvent = buildEvent({ sources: refs("site-a:1", "site-b:1") }),
  runs: SourceRun[] = [okRun("site-a"), okRun("site-b")],
) => {
  const store = new EventStore(db);
  await store.save({ events: [event], runs }, { range: DAY, now: NOW });
  const [stored] = await store.list(DAY);
  return stored!.id;
};

const save = async (
  db: Database,
  eventId: string,
  found: Stream[],
  runs: SourceRun[],
  now = NOW,
) => {
  await new StreamStore(db).save(eventId, { streams: found, runs }, { now });
  await expectConsistent(db);
};

const list = (db: Database, eventId: string) =>
  new StreamStore(db).list(eventId);

const urlsOf = async (db: Database, eventId: string) =>
  (await list(db, eventId)).map(({ url }) => url);

describe("save", () => {
  test("gives back the same streams, in the same order", async ({ db }) => {
    const id = await saveEvent(db);
    const found = [
      buildStream({
        url: B,
        language: "es",
        quality: 1080,
        latencyMs: 812.5,
        adCount: 0,
        score: 0.75,
      }),
      buildStream({ url: A, type: "iframe" }),
    ];

    await save(db, id, found, [okRun("site-a")]);

    // What is not known must come back as undefined: a null is not equal to it.
    expect(await list(db, id)).toEqual(found);
  });

  test("changes no row but the time of the update when the same answer comes again", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    const found = [buildStream({ url: A }), buildStream({ url: A2 })];
    await save(db, id, found, [okRun("site-a")]);
    const before = await readRows(db);

    await save(db, id, found, [okRun("site-a")], at("12:30"));

    expect(await readRows(db)).toEqual({
      ...before,
      streams: before.streams.map((row) => ({
        ...row,
        updatedAt: at("12:30"),
      })),
    });
  });

  test("saves how each source did", async ({ db }) => {
    const id = await saveEvent(db);

    await save(db, id, [], [failedRun("site-a")], at("12:30"));

    expect(await db.select().from(sourceRuns)).toContainEqual(
      expect.objectContaining({
        sourceId: "site-a",
        kind: "streams",
        status: "failed",
        error: "The site is down.",
        ranAt: at("12:30"),
      }),
    );
  });

  test("keeps the measurements that a new answer does not bring, but not the score", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    const measured = {
      language: "es",
      quality: 720,
      latencyMs: 900,
      adCount: 3,
    };
    await save(
      db,
      id,
      [buildStream({ ...measured, score: 0.5 })],
      [okRun("site-a")],
    );

    await save(db, id, [buildStream({ quality: 1080 })], [okRun("site-a")]);

    expect(await list(db, id)).toEqual([
      buildStream({ ...measured, quality: 1080 }),
    ]);
  });

  test("replaces a measurement with a new one, even with zero", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    await save(db, id, [buildStream({ adCount: 3 })], [okRun("site-a")]);

    await save(db, id, [buildStream({ adCount: 0 })], [okRun("site-a")]);

    expect(await list(db, id)).toMatchObject([{ adCount: 0 }]);
  });

  test("deletes the streams that a clean answer no longer has", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    const fromB = buildStream({ url: B, sourceId: "site-b" });
    await save(
      db,
      id,
      [buildStream({ url: A }), buildStream({ url: A2 }), fromB],
      [okRun("site-a"), okRun("site-b")],
    );

    await save(
      db,
      id,
      [buildStream({ url: A2 })],
      [okRun("site-a"), failedRun("site-b")],
    );

    expect(await urlsOf(db, id)).toEqual([A2, B]);
  });

  test.for([
    ["failed", failedRun("site-a")],
    ["dropped items", okRun("site-a", { discarded: 1 })],
    ["gave nothing", okRun("site-a", { accepted: 0 })],
  ] as const)("deletes nothing when the source %s", async ([, run], { db }) => {
    const id = await saveEvent(db);
    await save(db, id, [buildStream({ url: A })], [okRun("site-a")]);

    await save(db, id, [], [run]);

    expect(await urlsOf(db, id)).toEqual([A]);
  });

  test("leaves the streams of other events alone", async ({ db }) => {
    const id = await saveEvent(db);
    await new EventStore(db).save(
      {
        events: [buildOtherEvent()],
        runs: [okRun("site-a", { discarded: 1 })],
      },
      { range: DAY, now: NOW },
    );
    const other = (await new EventStore(db).list(DAY)).find(
      (event) => event.id !== id,
    )!;
    await save(db, other.id, [buildStream({ url: A })], [okRun("site-a")]);

    await save(db, id, [buildStream({ url: A2 })], [okRun("site-a")]);

    expect(await urlsOf(db, other.id)).toEqual([A]);
  });

  test("drops the streams of a source that was withdrawn while they were looked for", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    const fromB = buildEvent({ sources: refs("site-b:1") });
    await new EventStore(db).save(
      {
        events: [fromB, buildOtherEvent()],
        runs: [okRun("site-a"), okRun("site-b")],
      },
      { range: DAY, now: NOW },
    );

    await save(
      db,
      id,
      [buildStream({ url: A }), buildStream({ url: B, sourceId: "site-b" })],
      [okRun("site-a"), okRun("site-b")],
    );

    expect(await urlsOf(db, id)).toEqual([B]);
  });

  test("saves only the runs when the event is gone", async ({ db }) => {
    await save(
      db,
      "00000000-0000-4000-8000-000000000001",
      [buildStream()],
      [okRun("site-a")],
    );

    expect(await db.$count(streams)).toBe(0);
    expect(await db.$count(sourceRuns)).toBe(1);
  });

  test("saves a URL longer than an index of Postgres takes", async ({ db }) => {
    const id = await saveEvent(db);
    // Random letters, because Postgres compresses a repeated one.
    const token = Array.from({ length: 200 }, () => crypto.randomUUID()).join();
    const url = `https://a.test/live.m3u8?token=${token}`;

    await save(db, id, [buildStream({ url })], [okRun("site-a")]);
    await save(db, id, [buildStream({ url })], [okRun("site-a")]);

    expect(await urlsOf(db, id)).toEqual([url]);
  });

  test("keeps the first of two streams with the same URL", async ({ db }) => {
    const id = await saveEvent(db);

    await save(
      db,
      id,
      [buildStream(), buildStream({ sourceId: "site-b" })],
      [okRun("site-a"), okRun("site-b")],
    );

    expect(await list(db, id)).toMatchObject([{ sourceId: "site-a" }]);
  });
});

describe("list", () => {
  test("puts the streams of the main source first, whatever answer they came in", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    const fromB = buildStream({ url: B, sourceId: "site-b" });
    const runs = [okRun("site-a"), okRun("site-b")];
    await save(db, id, [buildStream({ url: A2 }), fromB], runs);

    await save(
      db,
      id,
      [buildStream({ url: A }), buildStream({ url: A2 })],
      [okRun("site-a"), failedRun("site-b")],
    );
    await save(db, id, [fromB], [failedRun("site-a"), okRun("site-b")]);

    expect(await urlsOf(db, id)).toEqual([A, A2, B]);
  });

  test("gives streams that can be ranked, for an event that can be asked about", async ({
    db,
  }) => {
    const id = await saveEvent(db);
    await save(
      db,
      id,
      [
        buildStream({ url: A, quality: 360 }),
        buildStream({ url: A2, quality: 1080 }),
      ],
      [okRun("site-a")],
    );

    const event = await new EventStore(db).find(id);

    expect(createEventId(event!.sources[0])).toBe("site-a:1");
    expect(rankStreams(await list(db, id))[0]?.url).toBe(A2);
  });

  test.for(["00000000-0000-4000-8000-000000000001", "site-a:1"])(
    "gives nothing for the id %j",
    async (id, { db }) => {
      expect(await list(db, id)).toEqual([]);
    },
  );
});
