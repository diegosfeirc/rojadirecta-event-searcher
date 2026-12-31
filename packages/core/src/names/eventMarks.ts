import type { SportsEvent } from "../domain/SportsEvent.ts";
import { readMarks, type Marks } from "./marks.ts";
import { findLeague } from "./normalizeLeague.ts";

/**
 * The marks of a whole event. One source writes `England Women`, and another
 * only says it in the league, so a mark counts wherever it is.
 */
export const eventMarks = ({
  sport,
  title,
  teams,
  league = "",
  leagueCountry,
}: SportsEvent): Marks => {
  const written = readMarks([title, ...(teams ?? []), league].join(" | "));
  const known = findLeague({ league, leagueCountry }, sport);
  const ages = new Set(written.ages);
  if (known?.age) ages.add(known.age);
  return {
    women: written.women || known?.women === true,
    ages: [...ages].sort(),
  };
};
