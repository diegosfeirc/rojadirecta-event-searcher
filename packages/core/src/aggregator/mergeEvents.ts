import type { SourceReference } from "../domain/SourceReference.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import { isSameEvent, type SameEventRule } from "./isSameEvent.ts";

/** Listings of the same match. */
interface EventGroup {
  /** The first listing. Others are compared only with it, so that 20:00, 20:20 and 20:40 never chain into one match. */
  base: SportsEvent;
  merged: SportsEvent;
}

/**
 * Merges the events that are the same match and sorts the result by start time.
 *
 * The order of `events` is their priority: the first listing of a match gives
 * its id, title and start, and the later ones only add their sources and the
 * teams or league that are still missing.
 *
 * Two events of one source are merged only if they also share an `externalId`:
 * a source that lists two matches knows that they are different.
 */
export const mergeEvents = (
  events: readonly SportsEvent[],
  isSame: SameEventRule = isSameEvent,
): SportsEvent[] => {
  const groups: EventGroup[] = [];
  for (const event of events) {
    const group = findGroup(groups, event, isSame);
    if (group) group.merged = addListing(group.merged, event);
    else groups.push({ base: event, merged: event });
  }
  return groups
    .map(({ merged }) => merged)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
};

/** The matching group that starts closest to the event; the first one if tied. */
const findGroup = (
  groups: readonly EventGroup[],
  event: SportsEvent,
  isSame: SameEventRule,
) => {
  let closest: EventGroup | undefined;
  let closestDistance = Infinity;
  for (const group of groups) {
    const distance = Math.abs(
      group.base.startsAt.getTime() - event.startsAt.getTime(),
    );
    if (
      distance < closestDistance &&
      isSame(group.base, event) &&
      sourcesAllowMerge(group.merged.sources, event.sources)
    ) {
      closest = group;
      closestDistance = distance;
    }
  }
  return closest;
};

/** Every source present on both sides must have a reference in common. */
const sourcesAllowMerge = (
  known: readonly SourceReference[],
  added: readonly SourceReference[],
) =>
  added.every(({ sourceId }) => {
    const ofSource = known.filter((ref) => ref.sourceId === sourceId);
    return (
      ofSource.length === 0 ||
      added.some((ref) => ofSource.some((other) => isSameReference(ref, other)))
    );
  });

const addListing = (merged: SportsEvent, event: SportsEvent): SportsEvent => ({
  ...merged,
  teams: merged.teams ?? event.teams,
  league: merged.league ?? event.league,
  sources: [
    ...merged.sources,
    ...event.sources.filter(
      (ref) => !merged.sources.some((other) => isSameReference(ref, other)),
    ),
  ],
});

const isSameReference = (a: SourceReference, b: SourceReference) =>
  a.sourceId === b.sourceId && a.externalId === b.externalId;
