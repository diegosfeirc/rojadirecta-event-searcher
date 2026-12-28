import { leaguesBySport, type League } from "../dictionary/leagues.ts";
import type { Sport } from "../domain/SportsEvent.ts";
import { AliasIndex } from "./AliasIndex.ts";
import { joinWords, readWords } from "./words.ts";

const toKey = (name: string) => joinWords(readWords(name));

const indexes: ReadonlyMap<string, AliasIndex<League>> = new Map(
  Object.entries(leaguesBySport).map(([sport, leagues]) => [
    sport,
    new AliasIndex(leagues, toKey),
  ]),
);

/** The league of the dictionary with exactly that name: `LaLiga` is not `LaLiga 2`, however alike they are. */
export const findLeague = (league: string, sport: Sport): League | undefined =>
  indexes.get(sport)?.find(toKey(league));

/**
 * One name for each league, as people call it in Chile, so that a filter does
 * not list it twice. A league that the dictionary does not know stays as it is.
 */
export const normalizeLeague = (league: string, sport: Sport): string =>
  findLeague(league, sport)?.name ?? league;
