import type { Sport } from "../domain/SportsEvent.ts";
import { americanFootballTeams } from "./americanFootballTeams.ts";
import { baseballTeams } from "./baseballTeams.ts";
import { basketballTeams } from "./basketballTeams.ts";
import { colleges } from "./colleges.ts";
import { footballTeams } from "./footballTeams.ts";
import { iceHockeyTeams } from "./iceHockeyTeams.ts";

/**
 * The other names of each team, by its usual name. Case, accents, punctuation,
 * `FC` and the like never matter, so an alias that only differs in them is not
 * needed.
 *
 * An alias must mean one team in its sport: `Rangers` is one in ice hockey,
 * but `Racing` is several clubs in football.
 */
export type TeamAliases = Readonly<Record<string, readonly string[]>>;

/** Each sport apart, because `Panthers` or `Jets` are different teams in each one. */
export const teamsBySport: Readonly<
  Partial<Record<Sport, readonly TeamAliases[]>>
> = {
  football: [footballTeams],
  basketball: [basketballTeams, colleges],
  "american-football": [americanFootballTeams, colleges],
  "ice-hockey": [iceHockeyTeams],
  baseball: [baseballTeams],
};
