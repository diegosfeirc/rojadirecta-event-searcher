import type { Sport } from "../domain/SportsEvent.ts";
import { foldText } from "../names/words.ts";

const SPORT_RULES: readonly [RegExp, Sport][] = [
  [/\b(?:american football|futbol americano|nfl|ncaaf)\b/, "american-football"],
  [/\b(?:ice hockey|hockey hielo|hockey|nhl|iihf)\b/, "ice-hockey"],
  [/\b(?:football|futbol|soccer)\b/, "football"],
  [/\b(?:basketball|baloncesto|basket|nba|ncaab)\b/, "basketball"],
  [/\b(?:baseball|beisbol|mlb)\b/, "baseball"],
  [/\b(?:boxing|boxeo)\b/, "boxing"],
  [/\b(?:mma|ufc|combat|combate|fight)\b/, "mma"],
  [/\b(?:tennis|tenis|atp|wta|davis cup|united cup)\b/, "tennis"],
  [/\b(?:cricket|criquet)\b/, "cricket"],
  [/\b(?:handball|balonmano)\b/, "handball"],
  [/\b(?:volleyball|voleibol)\b/, "volleyball"],
  [/\b(?:rugby)\b/, "rugby"],
  [
    /\b(?:motorsport|automovilismo|formula ?1|f1|motogp|moto ?2|moto ?3)\b/,
    "motorsport",
  ],
];

/** Maps Spanish or English sport labels (or league names) to the closed `Sport` enum. */
export const mapSport = (...hints: (string | undefined)[]): Sport => {
  for (const hint of hints) {
    if (!hint) continue;
    const normalized = foldText(hint);
    for (const [pattern, sport] of SPORT_RULES) {
      if (pattern.test(normalized)) return sport;
    }
  }
  return "other";
};
