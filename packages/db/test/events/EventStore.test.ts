import type { SourceRun, SportsEvent, Stream } from "@event-searcher/core";
import { asc, eq } from "drizzle-orm";
import { describe, expect } from "vitest";
import { EventStore } from "../../src/events/EventStore.ts";
import {
  events,
  eventSources,
  sourceRuns,
  streams,
  type Database,
} from "../../src/schema.ts";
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

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000001";

const save = async (
  db: Database,
  events: SportsEvent[],
  runs: SourceRun[],
  { range = DAY, now = NOW } = {},
) => {
  const saved = await new EventStore(db).save({ events, runs }, { range, now });
  await expectConsistent(db);
  return saved;
};

/** The only event of the day. */
const onlyEvent = async (db: Database) => {
  const found = await new EventStore(db).list(DAY);
  expect(found).toHaveLength(1);
  return found[0]!;
};

const addStreams = (db: Database, eventId: string, added: Stream[]) =>
  db.insert(streams).values(
    added.map((stream, position) => ({
      ...stream,
      eventId,
      position,
      createdAt: NOW,
      updatedAt: NOW,
    })),
  );

const urlsOf = async (db: Database, eventId?: string) => {
  const rows = await db.select().from(streams).orderBy(asc(streams.url));
  return rows
    .filter((row) => !eventId || row.eventId === eventId)
    .map(({ url }) => url);
};

const A = "https://a.test/live.m3u8";
const B = "https://b.test/live.m3u8";
const SHARED = "https://shared.test/live.m3u8";

describe("save", () => {
  test("changes no row when the same answer comes again, except for the runs", async ({
    db,
  }) => {
    const answer = [buildEvent(), buildOtherEvent()];
    const runs = [okRun("site-a", { accepted: 2 })];
    expect(await save(db, answer, runs)).toEqual({
      inserted: 2,
      updated: 0,
      merged: 0,
      withdrawn: 0,
      sourcesKept: [],
    });
    const before = await readRows(db);

    const again = await save(db, answer, runs, { now: at("12:30") });

    expect(again).toMatchObject({ inserted: 0, updated: 0, withdrawn: 0 });
    expect(await readRows(db)).toEqual(before);
    expect(await db.$count(sourceRuns)).toBe(2);
  });

  test("saves how each source did, with one line for its error", async ({
    db,
  }) => {
    await save(
      db,
      [buildEvent()],
      [okRun("site-a", { accepted: 3, discarded: 1 }), failedRun("site-b")],
    );

    expect(
      await db.select().from(sourceRuns).orderBy(sourceRuns.sourceId),
    ).toMatchObject([
      {
        sourceId: "site-a",
        kind: "events",
        status: "ok",
        durationMs: 120,
        accepted: 3,
        discarded: 1,
        error: null,
        ranAt: NOW,
      },
      {
        sourceId: "site-b",
        kind: "events",
        status: "failed",
        accepted: null,
        discarded: null,
        error: "The site is down.",
      },
    ]);
  });

  test("keeps the id when the event comes with another one but shares a reference", async ({
    db,
  }) => {
    const both = refs("site-a:1", "site-b:1");
    await save(
      db,
      [buildEvent({ sources: both })],
      [okRun("site-a"), okRun("site-b")],
    );
    const { id } = await onlyEvent(db);

    await save(
      db,
      [buildEvent({ id: "site-b:1", sources: refs("site-b:1") })],
      [failedRun("site-a"), okRun("site-b")],
    );

    expect((await onlyEvent(db)).id).toBe(id);
  });

  test("loses nothing while the main source is down twice in a row", async ({
    db,
  }) => {
    await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-b:1") })],
      [okRun("site-a"), okRun("site-b")],
    );
    const before = await onlyEvent(db);
    await addStreams(db, before.id, [
      buildStream({ url: A }),
      buildStream({ url: B, sourceId: "site-b" }),
    ]);
    const fromB = buildEvent({
      id: "site-b:1",
      title: "Syracuse @ Albany",
      startsAt: at("15:10"),
      sources: refs("site-b:1"),
    });

    for (let run = 0; run < 2; run++) {
      await save(db, [fromB], [failedRun("site-a"), okRun("site-b")]);
    }

    expect(await onlyEvent(db)).toEqual(before);
    expect(await urlsOf(db)).toEqual([A, B]);
  });

  test.for<[string, Date]>([
    ["before", NOW],
    ["after", at("15:05")],
  ])(
    "keeps the id and the streams of a match moved 15 minutes %s it starts",
    async ([, now], { db }) => {
      await save(db, [buildEvent()], [okRun("site-a")]);
      const { id } = await onlyEvent(db);
      await addStreams(db, id, [buildStream({ url: A })]);

      const moved = buildEvent({
        startsAt: at("15:15"),
        sources: refs("site-a:2"),
      });
      await save(db, [moved], [okRun("site-a")], { now });

      expect(await onlyEvent(db)).toEqual({ ...moved, id });
      expect(await urlsOf(db)).toEqual([A]);
    },
  );

  test("finds a match that moved out of the range by its reference", async ({
    db,
  }) => {
    await save(db, [buildEvent()], [okRun("site-a")]);
    const { id } = await onlyEvent(db);
    const nextWeek = new Date("2026-12-19T15:00:00Z");

    await save(db, [buildEvent({ startsAt: nextWeek })], [okRun("site-a")], {
      range: {
        from: new Date("2026-12-19T00:00:00Z"),
        to: new Date("2026-12-20T00:00:00Z"),
      },
    });

    expect(await new EventStore(db).find(id)).toMatchObject({
      startsAt: nextWeek,
    });
    expect(await db.$count(events)).toBe(1);
  });

  test("merges two stored events into the oldest, with the streams of both", async ({
    db,
  }) => {
    await save(db, [buildEvent()], [okRun("site-a")]);
    const oldest = await onlyEvent(db);
    // Its time is too far to be taken for the same match.
    const late = buildEvent({
      startsAt: at("17:00"),
      sources: refs("site-b:1"),
    });
    await save(db, [buildEvent(), late], [okRun("site-a"), okRun("site-b")], {
      now: at("12:10"),
    });
    const [, newest] = await new EventStore(db).list(DAY);
    await addStreams(db, oldest.id, [
      buildStream({ url: A }),
      buildStream({ url: SHARED, language: "es" }),
    ]);
    await addStreams(db, newest!.id, [
      buildStream({ url: B, sourceId: "site-b" }),
      buildStream({
        url: SHARED,
        sourceId: "site-b",
        language: "en",
        quality: 720,
      }),
    ]);

    const saved = await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-b:1") })],
      [okRun("site-a"), okRun("site-b")],
    );

    expect(saved).toMatchObject({ inserted: 0, updated: 1, merged: 1 });
    expect(await onlyEvent(db)).toMatchObject({
      id: oldest.id,
      sources: refs("site-a:1", "site-b:1"),
    });
    expect(await urlsOf(db)).toEqual([A, B, SHARED]);
    expect(
      (await db.select().from(streams)).find(({ url }) => url === SHARED),
    ).toMatchObject({ sourceId: "site-a", language: "es", quality: 720 });
  });

  test("keeps the oldest of two merged events, whatever their ids are", async ({
    db,
  }) => {
    const runs = [okRun("site-a"), okRun("site-b")];
    for (const older of [0, 1]) {
      await db.delete(events);
      await save(
        db,
        [
          buildEvent(),
          buildEvent({ startsAt: at("17:00"), sources: refs("site-b:1") }),
        ],
        runs,
      );
      const ids = (await new EventStore(db).list(DAY)).map(({ id }) => id);
      const oldest = ids.sort()[older]!;
      await db
        .update(events)
        .set({ createdAt: at("11:00") })
        .where(eq(events.id, oldest));

      await save(
        db,
        [buildEvent({ sources: refs("site-a:1", "site-b:1") })],
        runs,
      );

      expect((await onlyEvent(db)).id).toBe(oldest);
    }
  });

  test("moves only the streams whose source stays, and the newest data of each URL", async ({
    db,
  }) => {
    const runs = ["site-a", "site-b", "site-c", "site-d"].map((id) =>
      okRun(id),
    );
    await save(
      db,
      [
        buildEvent(),
        buildEvent({
          startsAt: at("17:00"),
          sources: refs("site-b:1", "site-d:1"),
        }),
        buildEvent({ startsAt: at("19:00"), sources: refs("site-c:1") }),
      ],
      runs,
    );
    const [stays, second, third] = await new EventStore(db).list(DAY);
    await db
      .update(events)
      .set({ createdAt: at("11:00") })
      .where(eq(events.id, stays!.id));
    await addStreams(db, second!.id, [
      buildStream({ url: SHARED, sourceId: "site-b", quality: 360 }),
      buildStream({ url: A, sourceId: "site-d" }),
    ]);
    await addStreams(db, third!.id, [
      buildStream({ url: SHARED, sourceId: "site-c", quality: 1080 }),
    ]);
    await db
      .update(streams)
      .set({ updatedAt: at("12:30") })
      .where(eq(streams.eventId, third!.id));

    // site-d answers without the match, so its reference is withdrawn.
    await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-b:1", "site-c:1") })],
      runs,
    );

    expect((await onlyEvent(db)).id).toBe(stays!.id);
    expect(await db.select().from(streams)).toMatchObject([
      { url: SHARED, sourceId: "site-c", quality: 1080 },
    ]);
  });

  test("merges three stored events that share a URL", async ({ db }) => {
    const far = ["15:00", "17:00", "19:00"].map((time, index) =>
      buildEvent({
        startsAt: at(time),
        sources: refs(`site-${"abc"[index]}:1`),
      }),
    );
    const runs = [okRun("site-a"), okRun("site-b"), okRun("site-c")];
    await save(db, far, runs);
    const stored = await new EventStore(db).list(DAY);
    for (const { id, sources } of stored) {
      await addStreams(db, id, [
        buildStream({ url: SHARED, sourceId: sources[0].sourceId }),
      ]);
    }

    await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-b:1", "site-c:1") })],
      runs,
    );

    const { id } = await onlyEvent(db);
    expect(await urlsOf(db, id)).toEqual([SHARED]);
    expect(await db.$count(streams)).toBe(1);
  });

  test("divides a stored event, and drops the streams of the source that left", async ({
    db,
  }) => {
    const runs = [okRun("site-a"), okRun("site-b")];
    await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-b:1") })],
      runs,
    );
    const { id } = await onlyEvent(db);
    await addStreams(db, id, [
      buildStream({ url: A }),
      buildStream({ url: B, sourceId: "site-b" }),
    ]);

    await save(
      db,
      [buildEvent(), buildOtherEvent({ sources: refs("site-b:1") })],
      runs,
    );

    const list = await new EventStore(db).list(DAY);
    expect(list).toHaveLength(2);
    expect(list.find((event) => event.id === id)?.title).toBe(
      "Albany - Syracuse",
    );
    expect(await urlsOf(db)).toEqual([A]);
  });

  test("keeps the streams of a source that still has another reference", async ({
    db,
  }) => {
    await save(
      db,
      [buildEvent({ sources: refs("site-a:1", "site-a:2") })],
      [okRun("site-a")],
    );
    const { id } = await onlyEvent(db);
    await addStreams(db, id, [buildStream({ url: A })]);

    await save(db, [buildEvent()], [okRun("site-a")]);

    expect((await onlyEvent(db)).sources).toEqual(refs("site-a:1"));
    expect(await urlsOf(db)).toEqual([A]);
  });

  test("withdraws a match and its streams when its source stops listing it", async ({
    db,
  }) => {
    await save(db, [buildEvent(), buildOtherEvent()], [okRun("site-a")]);
    const [first, second] = await new EventStore(db).list(DAY);
    await addStreams(db, first!.id, [buildStream({ url: A })]);
    await addStreams(db, second!.id, [buildStream({ url: A })]);

    expect(await save(db, [buildEvent()], [okRun("site-a")])).toMatchObject({
      withdrawn: 1,
    });

    expect((await onlyEvent(db)).title).toBe("Albany - Syracuse");
    expect(await db.$count(streams)).toBe(1);
  });

  test("withdraws a match of the range that starts far from everything in the answer", async ({
    db,
  }) => {
    const evening = buildOtherEvent({ startsAt: at("20:00") });
    await save(db, [buildEvent(), evening], [okRun("site-a")]);

    expect(await save(db, [evening], [okRun("site-a")])).toMatchObject({
      withdrawn: 1,
    });
  });

  test("recognizes a match that starts just before the range", async ({
    db,
  }) => {
    await save(db, [buildEvent()], [okRun("site-a")]);
    const { id } = await onlyEvent(db);

    await save(
      db,
      [buildEvent({ startsAt: at("15:15"), sources: refs("site-b:1") })],
      [failedRun("site-a"), okRun("site-b")],
      { range: { from: at("15:10"), to: DAY.to } },
    );

    expect(await onlyEvent(db)).toMatchObject({
      id,
      sources: refs("site-a:1", "site-b:1"),
    });
  });

  test("saves the longest reference that the domain takes", async ({ db }) => {
    // Three bytes each and never the same, because Postgres compresses a pattern.
    const externalId = Array.from({ length: 600 }, () =>
      String.fromCharCode(0x4e00 + Math.floor(Math.random() * 20_000)),
    ).join("");
    const event = buildEvent({ sources: [{ sourceId: "site-a", externalId }] });

    await save(db, [event], [okRun("site-a")]);

    expect((await onlyEvent(db)).sources).toEqual(event.sources);
  });

  test("keeps everything after an outage of every source", async ({ db }) => {
    await save(db, [buildEvent()], [okRun("site-a")]);
    const before = await readRows(db);

    expect(await save(db, [], [failedRun("site-a")])).toMatchObject({
      withdrawn: 0,
      sourcesKept: [{ sourceId: "site-a", reason: "failed" }],
    });

    expect(await readRows(db)).toEqual(before);
  });

  test("saves more events than fit in one batch", async ({ db }) => {
    const many = Array.from({ length: 1_500 }, (_, index) =>
      buildEvent({
        title: `Match ${String(index)}`,
        teams: [`Home ${String(index)}`, `Away ${String(index)}`],
        sources: refs(`site-a:${String(index)}`),
      }),
    );
    const runs = [okRun("site-a", { accepted: many.length })];

    expect(await save(db, many, runs)).toMatchObject({ inserted: 1_500 });
    expect(await save(db, many, runs)).toMatchObject({
      inserted: 0,
      updated: 0,
    });
  });

  test("writes nothing when a part of it fails", async ({ db }) => {
    const broken = { ...buildEvent(), title: null as unknown as string };

    await expect(save(db, [broken], [okRun("site-a")])).rejects.toThrow();

    expect(await db.$count(events)).toBe(0);
    expect(await db.$count(sourceRuns)).toBe(0);
  });
});

describe("reading", () => {
  test("gives back the same event, with the same instant", async ({ db }) => {
    const event = buildEvent({
      league: "Primera",
      leagueCountry: "CL",
      startsAt: new Date("2026-12-12T12:34:56.789-03:00"),
      sources: refs("site-b:7", "site-a:1"),
    });
    await save(db, [event], [okRun("site-a"), okRun("site-b")]);

    const found = await onlyEvent(db);

    expect(found).toStrictEqual({ ...event, id: found.id });
    expect(await new EventStore(db).find(found.id)).toStrictEqual(found);
  });

  test("gives the references in the order that was saved, whatever the one of the rows", async ({
    db,
  }) => {
    const sources = refs("site-a:1", "site-b:1", "site-c:1");
    await save(db, [buildEvent({ sources })], [okRun("site-a")]);
    await db.update(eventSources).set({ position: 10 });
    for (const [position, sourceId] of [
      [2, "site-a"],
      [0, "site-b"],
      [1, "site-c"],
    ] as const) {
      await db
        .update(eventSources)
        .set({ position })
        .where(eq(eventSources.sourceId, sourceId));
    }

    expect((await onlyEvent(db)).sources).toEqual(
      refs("site-b:1", "site-c:1", "site-a:1"),
    );
  });

  test("leaves out what was never known", async ({ db }) => {
    const bare = buildEvent({ title: "Practice 2", sport: "motorsport" });
    delete bare.teams;
    delete bare.league;
    await save(db, [bare], [okRun("site-a")]);

    const found = await onlyEvent(db);

    expect(found.teams).toBeUndefined();
    expect(found.league).toBeUndefined();
    expect(found.leagueCountry).toBeUndefined();
  });

  test("lists the events that start in the range, sorted, without its end", async ({
    db,
  }) => {
    const times = ["18:00", "15:00", "14:59", "16:00"];
    await save(
      db,
      times.map((time) =>
        buildEvent({
          title: time,
          teams: undefined,
          startsAt: at(time),
          sources: refs(`site-a:${time}`),
        }),
      ),
      [okRun("site-a")],
    );

    const found = await new EventStore(db).list({
      from: at("15:00"),
      to: at("18:00"),
    });

    expect(found.map(({ title }) => title)).toEqual(["15:00", "16:00"]);
  });

  test.for([UNKNOWN_ID, "site-a:1", "", "' OR 1=1"])(
    "finds nothing with the id %j",
    async (id, { db }) => {
      await save(db, [buildEvent()], [okRun("site-a")]);

      expect(await new EventStore(db).find(id)).toBeUndefined();
    },
  );
});
