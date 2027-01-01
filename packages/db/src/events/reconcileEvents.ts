import {
  createSameEventRule,
  type AggregatedEvents,
  type SourceReference,
  type SportsEvent,
  type TimeRange,
} from "@event-searcher/core";
import {
  canWithdraw,
  keepReason,
  type KeepReason,
} from "../runs/canWithdraw.ts";
import type { StoredEvent } from "./storedEvent.ts";

export interface ReconcileOptions {
  /** The range that the sources were asked for. */
  range: TimeRange;
  now: Date;
  /** Makes the id of an event that was not stored. */
  createId: () => string;
}

/** What to write so that the database holds the answer. */
export interface Reconciliation {
  inserted: StoredEvent[];
  /** Only the ones that changed, as they must end. */
  updated: StoredEvent[];
  /** Stored events that turned out to be another one, which gets their streams. */
  merged: { from: string; into: string }[];
  /** Ids of the events that no source lists any more. */
  withdrawn: string[];
  /** Sources whose missing events were kept, and why. */
  sourcesKept: { sourceId: string; reason: KeepReason }[];
}

/**
 * Decides what to insert, change and delete to store an answer of the
 * aggregator. It only decides: it reads no database and no clock.
 *
 * - The new data wins, and what it lacks is completed with the stored one.
 *   While the main source of a stored event is down it is the other way round,
 *   or its title and time would change with every outage.
 * - A reference is withdrawn when its source gave a clean answer without it and
 *   the match is in the range and has not started: some sites stop listing a
 *   match when it starts. An event left without references is deleted.
 *
 * @param stored every event that shares a reference with the answer, that may
 * be the same match as one of it, or that starts in the range; the oldest first
 */
export const reconcileEvents = (
  { events, runs }: AggregatedEvents,
  stored: readonly StoredEvent[],
  { range, now, createId }: ReconcileOptions,
): Reconciliation => {
  const listings = withUniqueReferences(events);
  const claims = claimStored(listings, stored);
  const listed = new Set(listings.flatMap(({ sources }) => sources.map(keyOf)));
  const failed = new Set(
    runs.filter(({ status }) => status === "failed").map((run) => run.sourceId),
  );
  const trusted = new Set(
    runs.filter(canWithdraw).map(({ sourceId }) => sourceId),
  );
  const isUpcoming = (startsAt: Date) =>
    startsAt >= range.from && startsAt < range.to && startsAt > now;

  const result: Reconciliation = {
    inserted: [],
    updated: [],
    merged: [],
    withdrawn: [],
    sourcesKept: runs.flatMap((run) => {
      const reason = keepReason(run);
      return reason ? [{ sourceId: run.sourceId, reason }] : [];
    }),
  };

  for (const listing of listings) {
    const known = claims.get(listing) ?? [];
    const [oldest, ...others] = known;
    if (!oldest) {
      result.inserted.push({ ...listing, id: createId() });
      continue;
    }

    const storedWins = failed.has(oldest.sources[0].sourceId);
    const versions: [SportsEvent, ...SportsEvent[]] = storedWins
      ? [oldest, ...others, listing]
      : [listing, ...known];
    const [{ startsAt }] = versions;
    const own = new Set(listing.sources.map(keyOf));
    const relisted = new Set(listing.sources.map(({ sourceId }) => sourceId));
    const isKept = (ref: SourceReference, event: SportsEvent) => {
      if (own.has(keyOf(ref))) return true;
      // It belongs to another event now, or its source lists this match under
      // another reference, which replaces it whatever the run says.
      if (listed.has(keyOf(ref)) || relisted.has(ref.sourceId)) return false;
      // Two sources may disagree on the time, and either could be right.
      const isAhead = isUpcoming(event.startsAt) && isUpcoming(startsAt);
      return !(trusted.has(ref.sourceId) && isAhead);
    };
    const references = uniqueReferences(
      versions.flatMap((event) =>
        event.sources.filter((ref) => isKept(ref, event)),
      ),
    );

    const event = combine(oldest.id, versions, references);
    if (!isSameData(event, oldest)) result.updated.push(event);
    result.merged.push(
      ...others.map(({ id }) => ({ from: id, into: oldest.id })),
    );
  }

  const claimed = new Set([...claims.values()].flat());
  for (const event of stored) {
    if (claimed.has(event)) continue;
    const [main, ...rest] = event.sources.filter(
      ({ sourceId }) => !(trusted.has(sourceId) && isUpcoming(event.startsAt)),
    );
    if (!main) result.withdrawn.push(event.id);
    else if (rest.length + 1 < event.sources.length) {
      result.updated.push({ ...event, sources: [main, ...rest] });
    }
  }
  return result;
};

const keyOf = ({ sourceId, externalId }: SourceReference) =>
  `${sourceId}:${externalId}`;

const uniqueReferences = (references: readonly SourceReference[]) => [
  ...new Map(references.map((ref) => [keyOf(ref), ref])).values(),
];

/**
 * A reference belongs to a single event: the first that brings it. An event
 * that only brings references of others is one of them, so it is left out.
 */
const withUniqueReferences = (events: readonly SportsEvent[]) => {
  const taken = new Set<string>();
  return events.flatMap((event): SportsEvent[] => {
    const [main, ...rest] = uniqueReferences(event.sources).filter(
      (ref) => !taken.has(keyOf(ref)),
    );
    if (!main) return [];
    for (const ref of [main, ...rest]) taken.add(keyOf(ref));
    return [{ ...event, sources: [main, ...rest] }];
  });
};

/**
 * The stored events that each event of the answer is, the oldest first. A
 * stored event is claimed only once.
 *
 * When several events of the answer share a stored one, it goes to the one that
 * brings its main reference, or else to the first of them. The others look for
 * another one in the second step, and get a new id if there is none.
 *
 * The references of the whole answer go first, so that a match that only looks
 * alike never takes the id of the one with the exact reference. Then the events
 * left without a stored one are compared with the stored ones left, which finds
 * a match whose reference changed with its time, and two sources that never
 * answer together. A stored event whose reference is still in the answer was
 * claimed by it, so the second step never joins two matches of one source.
 */
const claimStored = (
  events: readonly SportsEvent[],
  stored: readonly StoredEvent[],
): Map<SportsEvent, StoredEvent[]> => {
  const claims = new Map<SportsEvent, StoredEvent[]>();
  const free = new Set(stored);

  const holders = new Map(
    events.flatMap(({ sources }, index) =>
      sources.map((ref) => [keyOf(ref), index] as const),
    ),
  );
  for (const candidate of stored) {
    const [main, ...others] = candidate.sources.map((ref) =>
      holders.get(keyOf(ref)),
    );
    // Infinity, which is the place of no event, when nobody brings any.
    const first = Math.min(...others.map((index) => index ?? Infinity));
    const event = events[main ?? first];
    if (!event) continue;
    claims.set(event, [...(claims.get(event) ?? []), candidate]);
    free.delete(candidate);
  }

  const isSame = createSameEventRule();
  const distance = (a: SportsEvent, b: SportsEvent) =>
    Math.abs(a.startsAt.getTime() - b.startsAt.getTime());
  const pairs = events
    .filter((event) => !claims.has(event))
    .flatMap((event) =>
      [...free]
        .filter((candidate) => isSame(candidate, event))
        .map((candidate) => ({ event, candidate })),
    )
    // The closest pair of all goes first, not the first event of the answer.
    .sort(
      (a, b) => distance(a.event, a.candidate) - distance(b.event, b.candidate),
    );
  for (const { event, candidate } of pairs) {
    if (claims.has(event) || !free.delete(candidate)) continue;
    claims.set(event, [candidate]);
  }
  return claims;
};

/** The data of the first version, completed with what only the next ones have. */
const combine = (
  id: string,
  versions: readonly [SportsEvent, ...SportsEvent[]],
  references: readonly SourceReference[],
): StoredEvent => {
  const [{ sport, title, startsAt }] = versions;
  // Both from one version, or a league could end up in the country of another.
  const named = versions.find(({ league }) => league);
  return {
    id,
    sport,
    title,
    teams: versions.find(({ teams }) => teams)?.teams,
    league: named?.league,
    leagueCountry: named?.leagueCountry,
    startsAt,
    // Never empty: the references of the answer always stay.
    sources: references as StoredEvent["sources"],
  };
};

/** Compares everything but the id. A field that is missing equals one set to `undefined`. */
const isSameData = (a: SportsEvent, b: SportsEvent) =>
  JSON.stringify(dataOf(a)) === JSON.stringify(dataOf(b));

const dataOf = (event: SportsEvent) => [
  event.sport,
  event.title,
  event.teams,
  event.league,
  event.leagueCountry,
  event.startsAt.getTime(),
  event.sources.map(keyOf),
];
