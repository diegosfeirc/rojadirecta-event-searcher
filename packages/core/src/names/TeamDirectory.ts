import { teamsBySport, type TeamAliases } from "../dictionary/teams.ts";
import type { Sport } from "../domain/SportsEvent.ts";
import { AliasIndex } from "./AliasIndex.ts";
import { parseName } from "./parseName.ts";
import { joinWords, type Word } from "./words.ts";

export interface Team {
  /** The usual name. */
  name: string;
  aliases: readonly string[];
}

/** The name of a team or player, with everything that is known about it. */
export interface TeamName {
  words: readonly Word[];
  isReserve: boolean;
  /** Its entry in the dictionary: the first team, also when the name is of its reserves. */
  team?: Team;
}

/** Knows which team of the dictionary a name means. */
export class TeamDirectory {
  private readonly bySport: ReadonlyMap<string, AliasIndex<Team>>;

  constructor(teams: Readonly<Partial<Record<Sport, readonly TeamAliases[]>>>) {
    this.bySport = new Map(
      Object.entries(teams).map(([sport, lists]) => [
        sport,
        new AliasIndex(lists.flatMap(toTeams), keysOf),
      ]),
    );
  }

  /** Reads a name: first whole, so that `Willem II` is a first team, and then without its reserve mark. */
  find(name: string, sport: Sport): TeamName {
    const index = this.bySport.get(sport);
    const { words, reserveMark } = parseName(name);
    if (reserveMark === "") {
      return { words, isReserve: false, team: index?.find(joinWords(words)) };
    }
    const whole = [...words, { text: reserveMark, abbreviated: false }];
    const firstTeam = index?.find(joinWords(whole));
    return firstTeam
      ? { words: whole, isReserve: false, team: firstTeam }
      : { words, isReserve: true, team: index?.find(joinWords(words)) };
  }
}

const toTeams = (list: TeamAliases): Team[] =>
  Object.entries(list).map(([name, aliases]) => ({ name, aliases }));

const keysOf = ({ name, aliases }: Team) =>
  [name, ...aliases].map((text) => {
    const { words, reserveMark } = parseName(text);
    return joinWords(words) + reserveMark;
  });

/** The one with the teams of `dictionary/`. */
export const teamDirectory = new TeamDirectory(teamsBySport);
