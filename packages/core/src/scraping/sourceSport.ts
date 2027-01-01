import type { Sport } from "../domain/SportsEvent.ts";
import { findSportOfLeague } from "../names/normalizeLeague.ts";
import { foldText } from "../names/words.ts";

/** Words that can only mean one sport. The first rule that matches wins. */
const SPORT_RULES: readonly [RegExp, Sport][] = [
  // Known sports that the model does not have. They are here so that they are
  // never taken for football, nor for the default sport of a site.
  [
    /\b(?:australian football|afl|futsal|futbol sala|wwe|aew|wrestling|lucha libre|darts?|dardos|padel|table tennis|tenis de mesa|(?:field|roller) hockey|hockey (?:hierba|patines)|cycling|ciclismo|golf|snooker|billiards?|billar)\b/,
    "other",
  ],
  [
    /\b(?:american football|futbol americano|college football|ncaa football|nfl|ncaaf)\b/,
    "american-football",
  ],
  [/\b(?:ice hockey|hockey hielo|hockey|nhl|khl|iihf)\b/, "ice-hockey"],
  [
    /\b(?:basketball|baloncesto|basquetbol|basquet|basket|w?nba|ncaa[bmw]|euroleague|euroliga|acb|liga endesa)\b/,
    "basketball",
  ],
  [/\b(?:baseball|beisbol|mlb)\b/, "baseball"],
  [/\b(?:box|boxing|boxeo)\b/, "boxing"],
  [/\b(?:mma|ufc|combat|combate|fight)\b/, "mma"],
  [/\b(?:tennis|tenis|atp|wta|davis cup|copa davis|united cup)\b/, "tennis"],
  [/\b(?:cricket|criquet)\b/, "cricket"],
  [/\b(?:handball|balonmano)\b/, "handball"],
  [/\b(?:volleyball|volley|voleibol)\b/, "volleyball"],
  [/\b(?:rugby|six nations|seis naciones)\b/, "rugby"],
  [
    /\b(?:motor ?sports?|automovilismo|formula ?[1-3]|f1|moto ?(?:gp|2|3)|nascar|indycar)\b/,
    "motorsport",
  ],
];

/** Alone it says no sport, and next to "football" it could be either of the two. */
const NCAA = /\bncaa\b/;
const FOOTBALL = /\b(?:football|futbol|soccer)\b/;

/**
 * Maps the Spanish or English labels of a site (sports or league names) to the
 * closed `Sport` enum. A word of one sport goes first, then a league that the
 * dictionary knows, and then plain "football", which many sites also write next
 * to other sports.
 *
 * @param fallback the sport of a site that does not label its main one
 */
export const mapSport = (
  labels: readonly (string | undefined)[],
  fallback: Sport = "other",
): Sport => {
  // Hyphens too become spaces, so that `american-football` is not plain football.
  const texts = labels.map((label = "") =>
    foldText(label).replace(/[^\p{L}\p{N}]+/gu, " "),
  );
  for (const text of texts) {
    const rule = SPORT_RULES.find(([pattern]) => pattern.test(text));
    if (rule) return rule[1];
  }
  for (const text of texts) {
    const sport = findSportOfLeague(text);
    if (sport) return sport;
  }
  if (texts.some((text) => NCAA.test(text))) return "other";
  return texts.some((text) => FOOTBALL.test(text)) ? "football" : fallback;
};
