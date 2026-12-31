import type { Sport } from "../domain/SportsEvent.ts";
import { americanFootballTeams } from "./americanFootballTeams.ts";
import { baseballTeams } from "./baseballTeams.ts";
import { basketballTeams } from "./basketballTeams.ts";
import { colleges } from "./colleges.ts";
import { countries } from "./countries.ts";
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

/**
 * Each sport apart, because `Panthers` or `Jets` are different teams in each
 * one. American football has no countries, so `Georgia` is a college there. In
 * basketball it can be both, and then nobody knows which one it is.
 */
export const teamsBySport: Readonly<
  Partial<Record<Sport, readonly TeamAliases[]>>
> = {
  football: [footballTeams, countries],
  basketball: [basketballTeams, colleges, countries],
  "american-football": [americanFootballTeams, colleges],
  "ice-hockey": [iceHockeyTeams, countries],
  baseball: [baseballTeams, countries],
  cricket: [countries],
  handball: [countries],
  rugby: [countries],
  tennis: [countries],
  volleyball: [countries],
  other: [countries],
};
