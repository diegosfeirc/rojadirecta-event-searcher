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
 * teams or league, with its country, that are still missing.
 *
 * Within one source the `externalId` decides, not the rule: the same one is
 * the same event, even if its data changed, and different ones are different
 * matches, because the source knows them apart.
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

/**
 * The group that already has a reference of the event. Otherwise, the matching
 * group that starts closest to it; the first one if tied.
 */
const findGroup = (
  groups: readonly EventGroup[],
  event: SportsEvent,
  isSame: SameEventRule,
) => {
  const known = groups.find(({ merged }) =>
    merged.sources.some((ref) => hasReference(event, ref)),
  );
  if (known) return known;

  let closest: EventGroup | undefined;
  let closestDistance = Infinity;
  for (const group of groups) {
    const distance = Math.abs(
      group.base.startsAt.getTime() - event.startsAt.getTime(),
    );
    if (
      distance < closestDistance &&
      isSame(group.base, event) &&
      !shareSource(group.merged, event)
    ) {
      closest = group;
      closestDistance = distance;
    }
  }
  return closest;
};

const shareSource = (a: SportsEvent, b: SportsEvent) =>
  a.sources.some(({ sourceId }) =>
    b.sources.some((other) => other.sourceId === sourceId),
  );

const addListing = (merged: SportsEvent, event: SportsEvent): SportsEvent => {
  // Both from one listing, or a league could end up in the country of another one.
  const { league, leagueCountry } = merged.league ? merged : event;
  return {
    ...merged,
    teams: merged.teams ?? event.teams,
    league,
    leagueCountry,
    sources: [
      ...merged.sources,
      ...event.sources.filter((ref) => !hasReference(merged, ref)),
    ],
  };
};

const hasReference = (
  { sources }: SportsEvent,
  { sourceId, externalId }: SourceReference,
) =>
  sources.some(
    (ref) => ref.sourceId === sourceId && ref.externalId === externalId,
  );
