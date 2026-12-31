import { leaguesBySport, type League } from "../dictionary/leagues.ts";
import {
  sportSchema,
  type Sport,
  type SportsEvent,
} from "../domain/SportsEvent.ts";
import { AliasIndex } from "./AliasIndex.ts";
import { joinWords, readWords } from "./words.ts";

/** The league of an event: both always go together. */
export type LeagueName = Pick<SportsEvent, "leagueCountry"> & {
  league: string;
};

/** The words have no spaces, so a country can never be taken for one. */
const toKey = (name: string, country?: string) =>
  [...(country ? [country] : []), joinWords(readWords(name))].join(" ");

/** The bare name counts only with its country, or alone if the league has none. */
const keysOf = ({ name, country, aliases }: League) => [
  toKey(name, country),
  ...aliases.flatMap((alias) => [toKey(alias), toKey(alias, country)]),
];

const indexes: ReadonlyMap<string, AliasIndex<League>> = new Map(
  Object.entries(leaguesBySport).map(([sport, leagues]) => [
    sport,
    new AliasIndex(leagues, keysOf),
  ]),
);

/**
 * The league of the dictionary with exactly that name: `LaLiga` is not
 * `LaLiga 2`, however alike they are. None when several countries use the name
 * and there is no country, or when the country is another one.
 */
export const findLeague = (
  { league, leagueCountry }: Partial<LeagueName>,
  sport: Sport,
): League | undefined =>
  league ? indexes.get(sport)?.find(toKey(league, leagueCountry)) : undefined;

/**
 * The sport that has a league with that name. None when several do, like
 * `NCAA`, because a guess could be wrong.
 */
export const findSportOfLeague = (league: string): Sport | undefined => {
  const sports = sportSchema.options.filter((sport) =>
    findLeague({ league }, sport),
  );
  return sports.length === 1 ? sports[0] : undefined;
};

/**
 * One name and country for each league, as people call it in Chile, so that a
 * filter does not list it twice. The name alone is not enough to tell two
 * leagues apart: `Bundesliga` is one of Germany and one of Austria. A league
 * that the dictionary does not know stays as it is.
 */
export const normalizeLeague = (
  { league, leagueCountry }: LeagueName,
  sport: Sport,
): LeagueName => {
  const known = findLeague({ league, leagueCountry }, sport);
  if (known) return toLeagueName(known.name, known.country);
  return toLeagueName(league, leagueCountry);
};

const toLeagueName = (league: string, leagueCountry?: string): LeagueName =>
  leagueCountry ? { league, leagueCountry } : { league };
