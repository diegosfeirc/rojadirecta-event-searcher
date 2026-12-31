import type { League } from "../dictionary/leagues.ts";
import type { SportsEvent } from "../domain/SportsEvent.ts";
import { isCertainlySameTeam, isSimilarTeam } from "../names/compareTeams.ts";
import { eventMarks } from "../names/eventMarks.ts";
import { findLeague } from "../names/normalizeLeague.ts";
import { assertThreshold } from "../names/similarity.ts";
import { teamDirectory, type TeamName } from "../names/TeamDirectory.ts";
import { foldText } from "../names/words.ts";

/** Decides whether two events are the same match listed twice. */
export type SameEventRule = (a: SportsEvent, b: SportsEvent) => boolean;

export interface SameEventOptions {
  /** How alike two spellings of a team must be, from 0 to 1. */
  nameThreshold?: number;
}

/** What the rule compares of an event. */
interface EventFacts {
  /** Absent when the event has no teams, or one of them is not known yet. */
  teams?: readonly [TeamName, TeamName];
  /** Empty when there is nothing to compare. */
  title: string;
  /** Women and ages, as one text. */
  marks: string;
  /**
   * Only a league of the dictionary: the others are written in too many ways.
   * The league itself and not its name, which several countries may use.
   */
  league?: League;
}

/** Sources round or delay the start of the same match by some minutes. */
const MAX_START_DIFFERENCE_MS = 30 * 60_000;

const DEFAULT_NAME_THRESHOLD = 0.8;

/** What a source writes, in a name or inside a title, when a side is not known yet. */
const PLACEHOLDER =
  /\bt[\s.]*b[\s.]*[ad]\b|\bpor[\s-]*(?:definir|confirmar)\b/i;

/**
 * A rule that takes two events for the same match when they have the same
 * sport, start within 30 minutes and have the same teams, in any order because
 * in some countries the visitor goes first.
 *
 * One team must be the same for certain, and then the other only has to look
 * alike: a team does not play two matches at once. Two teams that only look
 * alike are not enough, or `Michigan - Iowa` would be `Michigan State - Iowa State`.
 *
 * Women, ages and reserve teams are always apart, and so are two leagues that
 * the dictionary knows. When in doubt it says no: a wrong merge hides a match,
 * a duplicate can at least be seen.
 *
 * When either event has no teams the titles must be equal except for case,
 * accents, spaces and punctuation: `Practice 2` and `Practice 3` look alike.
 *
 * It remembers what it read of each event, so an event must not change later.
 *
 * @throws RangeError when the threshold is not from 0 to 1
 */
export const createSameEventRule = ({
  nameThreshold = DEFAULT_NAME_THRESHOLD,
}: SameEventOptions = {}): SameEventRule => {
  assertThreshold(nameThreshold);
  const known = new WeakMap<SportsEvent, EventFacts>();
  const factsOf = (event: SportsEvent) => {
    const facts = known.get(event) ?? readFacts(event);
    known.set(event, facts);
    return facts;
  };
  const isSamePair = (
    [a1, a2]: readonly [TeamName, TeamName],
    [b1, b2]: readonly [TeamName, TeamName],
  ) =>
    isCertainlySameTeam(a1, b1)
      ? isSimilarTeam(a2, b2, nameThreshold)
      : isCertainlySameTeam(a2, b2) && isSimilarTeam(a1, b1, nameThreshold);

  return (a, b) => {
    // The cheap checks go first: they discard almost every pair.
    if (a.sport !== b.sport) return false;
    const difference = Math.abs(a.startsAt.getTime() - b.startsAt.getTime());
    if (difference > MAX_START_DIFFERENCE_MS) return false;

    const first = factsOf(a);
    const second = factsOf(b);
    if (first.marks !== second.marks) return false;
    if (first.league && second.league && first.league !== second.league) {
      return false;
    }
    if (!a.teams || !b.teams) {
      return first.title !== "" && first.title === second.title;
    }
    if (!first.teams || !second.teams) return false;
    const [home, away] = second.teams;
    return (
      isSamePair(first.teams, [home, away]) ||
      isSamePair(first.teams, [away, home])
    );
  };
};

/** The rule with its default threshold. */
export const isSameEvent: SameEventRule = createSameEventRule();

const readFacts = (event: SportsEvent): EventFacts => {
  const { sport, teams, title } = event;
  const { women, ages } = eventMarks(event);
  return {
    teams: teams?.some(isUnknown)
      ? undefined
      : teams && [
          teamDirectory.find(teams[0], sport),
          teamDirectory.find(teams[1], sport),
        ],
    title: isUnknown(title) ? "" : lettersOf(title),
    marks: [women ? "women" : "men", ...ages].join(" "),
    league: findLeague(event, sport),
  };
};

/** Unknown names never match: two undecided matches may not be the same one. */
const isUnknown = (name: string) => PLACEHOLDER.test(name);

/** Letters and digits of any alphabet. */
const lettersOf = (text: string) =>
  foldText(text).replace(/[^\p{L}\p{N}]/gu, "");
