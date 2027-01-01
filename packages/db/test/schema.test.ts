import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { events, eventSources, sources, streams } from "../src/schema.ts";
import { test } from "./support/testDatabase.ts";

const now = new Date("2026-12-12T12:00:00Z");
const id = "0b0f6c39-6f0c-4b52-9d3e-1f0a3f1c9a01";

test("deletes the references and streams of an event with it", async ({
  db,
}) => {
  await db.insert(sources).values({ id: "site-a" });
  await db.insert(events).values({
    id,
    sport: "football",
    title: "Albany - Syracuse",
    teams: ["Albany", "Syracuse"],
    startsAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await db
    .insert(eventSources)
    .values({ sourceId: "site-a", externalId: "1", eventId: id, position: 0 });
  await db.insert(streams).values({
    eventId: id,
    url: "https://stream.test/live.m3u8",
    sourceId: "site-a",
    type: "m3u8",
    position: 0,
    createdAt: now,
    updatedAt: now,
  });
  expect(await db.select().from(events)).toMatchObject([
    { teams: ["Albany", "Syracuse"], league: null, startsAt: now },
  ]);

  await db.delete(events).where(eq(events.id, id));

  expect(await db.select().from(eventSources)).toEqual([]);
  expect(await db.select().from(streams)).toEqual([]);
});
