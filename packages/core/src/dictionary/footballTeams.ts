import { chileanTeams } from "./chileanTeams.ts";
import { europeanTeams } from "./europeanTeams.ts";
import { mlsTeams } from "./mlsTeams.ts";
import type { TeamAliases } from "./teams.ts";

/** Other clubs whose names the sources shorten or misspell so much that no rule could match them. */
const shortenedTeams: TeamAliases = {
  "Al Ahli": ["Al Ahli Saudi", "Al Ahli Jeddah"],
  "Al Ahli Doha": ["Al Ahli Qatar"],
  "Al Ahly": ["Al Ahly Cairo"],
  "Athletico Paranaense": ["Athletico-PR", "Atlético Paranaense"],
  "Atlético Goianiense": ["Atlético GO"],
  "Atlético Nacional": ["Atl. Nacional"],
  "Bruk-Bet Termalica Nieciecza": [
    "Termalica B-B.",
    "Termalica",
    "Termalica Nieciecza",
  ],
  "Espérance de Tunis": ["ES Tunis", "Espérance Sportive de Tunis"],
  "Estudiantes de La Plata": ["Estudiantes LP"],
  "Go Ahead Eagles": ["GA Eagles"],
  "KV Kortrijk": ["Kortrijk", "Kotrijk"],
  "Standard Liège": ["St. Liège", "Standard de Liège"],
  "TSV 1860 München": ["Munich 1860", "1860 Munich", "1860 München"],
  "West Bromwich Albion": ["West Brom", "West Bromwich"],
  "Willem II": ["Willem II Tilburg"],
  // Rojadirecta writes "Wisla" for this one and "Plock" for the other. A source
  // that writes "Wisla" for Wisła Płock leaves its match as a duplicate.
  "Wisła Kraków": ["Wisła"],
  "Wisła Płock": ["Płock"],
  "Wolverhampton Wanderers": ["Wolves", "Wolverhampton"],
};

export const footballTeams: TeamAliases = {
  ...chileanTeams,
  ...europeanTeams,
  ...mlsTeams,
  ...shortenedTeams,
};
