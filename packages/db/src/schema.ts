import type { Sport, SourceRun, StreamType } from "@event-searcher/core";
import { sql } from "drizzle-orm";
import {
  bigint,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  type PgDatabase,
  type PgQueryResultHKT,
} from "drizzle-orm/pg-core";

/**
 * A connection to Postgres, or a transaction of one. It names no driver, so the
 * same code runs over `pg` and over PGlite, the Postgres that the tests embed.
 */
export type Database = PgDatabase<PgQueryResultHKT>;

/** What was asked to a source: the list of events, or the streams of one. */
export type RunKind = "events" | "streams";

const instant = (name: string) => timestamp(name, { withTimezone: true });

// Closed lists, like the sport, are text with a type and not enums of Postgres:
// a new sport must not need a migration. The zod schemas check them on reading.

/** Every source that was ever saved. They register themselves. */
export const sources = pgTable("sources", {
  id: text("id").primaryKey(),
  createdAt: instant("created_at").notNull().defaultNow(),
});

export const events = pgTable(
  "events",
  {
    /** Our own and stable. The id of the domain changes from one answer to the next. */
    id: uuid("id").primaryKey(),
    sport: text("sport").$type<Sport>().notNull(),
    title: text("title").notNull(),
    teams: text("teams").array().$type<[string, string]>(),
    league: text("league"),
    leagueCountry: text("league_country"),
    startsAt: instant("starts_at").notNull(),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (table) => [index("events_starts_at_idx").on(table.startsAt)],
);

/** Where each source lists an event. A stored event is recognized by them. */
export const eventSources = pgTable(
  "event_sources",
  {
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    externalId: text("external_id").notNull(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    /** Place in the `sources` of the event: the first one is the main source. */
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sourceId, table.externalId] }),
    index("event_sources_event_id_idx").on(table.eventId),
  ],
);

export const streams = pgTable(
  "streams",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** In the key instead of the URL: an index takes no text over some 2.7 KB, and some playlists carry long tokens. */
    urlHash: text("url_hash")
      .notNull()
      .generatedAlwaysAs(sql`md5(url)`),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    type: text("type").$type<StreamType>().notNull(),
    /** Place in the answer it came with. */
    position: integer("position").notNull(),
    language: text("language"),
    // The domain takes any safe integer in these two, and one that does not fit
    // would make the whole answer fail.
    quality: bigint("quality", { mode: "number" }),
    adCount: bigint("ad_count", { mode: "number" }),
    latencyMs: doublePrecision("latency_ms"),
    score: doublePrecision("score"),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.urlHash] })],
);

/** How each source did each time it was asked. */
export const sourceRuns = pgTable(
  "source_runs",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    kind: text("kind").$type<RunKind>().notNull(),
    status: text("status").$type<SourceRun["status"]>().notNull(),
    durationMs: doublePrecision("duration_ms").notNull(),
    /** Only of a run that ended well, like `discarded`. */
    accepted: integer("accepted"),
    discarded: integer("discarded"),
    /** Only of a run that failed. */
    error: text("error"),
    ranAt: instant("ran_at").notNull(),
  },
  (table) => [
    index("source_runs_ran_at_source_id_status_idx").on(
      table.ranAt,
      table.sourceId,
      table.status,
    ),
  ],
);
