import type { SourceReference } from "../domain/SourceReference.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import { findLeague } from "../names/normalizeLeague.ts";
import { isSameEvent, type SameEventRule } from "../names/isSameEvent.ts";

/** Listings of the same match. */
interface EventGroup {
  /** The first listing. Others are compared only with it, so that 20:00, 20:20 and 20:40 never chain into one match. */
  base: SportsEvent;
  /** The first listing, but in the first league of the group that the dictionary knows. Others must match it too. */
  baseInLeague: SportsEvent;
  merged: SportsEvent;
}

/**
 * Merges the events that are the same match and sorts the result by start time.
 *
 * The order of `events` is their priority: the first listing of a match gives
 * its id, title and start, and the later ones only add their sources and the
 * teams or league, with its country, that are still missing.
 *
 * The league gets more care, because two different ones are never the same match:
 * - A listing must fit the known league of the group, even if it came with a
 *   later listing. Otherwise a first listing without a league would join two
 *   others that are different matches, and hide one.
 * - A name like `Bundesliga`, which several countries use, gives way to a later
 *   listing that says which one it is, or a filter would list that league twice.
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
    if (group) {
      group.merged = addListing(group.merged, event);
      group.baseInLeague = addLeague(group.baseInLeague, event);
    } else groups.push({ base: event, baseInLeague: event, merged: event });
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
      isSame(group.baseInLeague, event) &&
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
  const { league, leagueCountry } =
    !merged.league || isClearerLeague(event, merged) ? event : merged;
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

/** The base in the league of the event, when only that one is known. */
const addLeague = (base: SportsEvent, event: SportsEvent): SportsEvent => {
  if (findLeague(base, base.sport) || !findLeague(event, event.sport)) {
    return base;
  }
  const { league, leagueCountry } = event;
  return { ...base, league, leagueCountry };
};

/** Whether `event` says the country of a league that `merged` only names. */
const isClearerLeague = (event: SportsEvent, merged: SportsEvent) => {
  const { sport, league, leagueCountry } = merged;
  if (leagueCountry || findLeague({ league }, sport)) return false;
  const known = findLeague(event, sport);
  return (
    known !== undefined &&
    findLeague({ league, leagueCountry: known.country }, sport) === known
  );
};

const hasReference = (
  { sources }: SportsEvent,
  { sourceId, externalId }: SourceReference,
) =>
  sources.some(
    (ref) => ref.sourceId === sourceId && ref.externalId === externalId,
  );
