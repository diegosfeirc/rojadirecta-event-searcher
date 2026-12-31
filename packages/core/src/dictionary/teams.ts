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
 * Basketball has a college called `Georgia` too. If the name meant both it would
 * count as unknown, and then it looks like `Georgia Tech`. The country has no
 * other name, so without it nothing is lost.
 */
const countriesOfBasketball: TeamAliases = Object.fromEntries(
  Object.entries(countries).filter(([name]) => name !== "Georgia"),
);

/** Each sport apart, because `Panthers` or `Jets` are different teams in each one. */
export const teamsBySport: Readonly<
  Partial<Record<Sport, readonly TeamAliases[]>>
> = {
  football: [footballTeams, countries],
  basketball: [basketballTeams, colleges, countriesOfBasketball],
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
