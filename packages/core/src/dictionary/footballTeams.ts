import type { TeamAliases } from "./teams.ts";

/** The first division of Chile. */
const chileanTeams: TeamAliases = {
  "Audax Italiano": ["Audax"],
  Cobresal: [],
  "Colo-Colo": [],
  "Coquimbo Unido": ["Coquimbo"],
  "Deportes Concepción": ["Dep. Concepción", "D. Concepción"],
  "Deportes La Serena": ["La Serena", "Dep. La Serena", "D. La Serena"],
  "Deportes Limache": ["Limache", "Dep. Limache", "D. Limache"],
  // "Everton" alone is also the English club.
  "Everton de Viña del Mar": ["Everton Viña del Mar", "Everton de Viña"],
  Huachipato: [],
  Ñublense: [],
  "O'Higgins": [],
  Palestino: [],
  "Unión La Calera": ["U. La Calera", "La Calera"],
  "Universidad Católica": ["U. Católica", "Católica", "La Católica", "UC"],
  "Universidad de Chile": ["U. de Chile", "U. Chile", "La U"],
  "Universidad de Concepción": ["U. de Concepción", "U. Concepción", "UdeC"],
};

/** Clubs whose names the sources shorten or misspell so much that no rule could match them. */
const shortenedTeams: TeamAliases = {
  "Al Ahli": ["Al Ahli Saudi", "Al Ahli Jeddah"],
  "Al Ahli Doha": ["Al Ahli Qatar"],
  "Al Ahly": ["Al Ahly Cairo"],
  "Athletico Paranaense": ["Athletico-PR", "Atlético Paranaense"],
  "Atlético de Madrid": ["Atl. Madrid", "Atlético Madrid", "Atleti"],
  "Atlético Goianiense": ["Atlético GO"],
  "Atlético Nacional": ["Atl. Nacional"],
  "Bayer Leverkusen": ["B. Leverkusen", "Bayer 04 Leverkusen", "Leverkusen"],
  "Borussia Dortmund": ["B. Dortmund", "Dortmund", "BVB"],
  "Borussia Mönchengladbach": [
    "B. M'gladbach",
    "M'gladbach",
    "Mönchengladbach",
    "Gladbach",
  ],
  "Bruk-Bet Termalica Nieciecza": [
    "Termalica B-B.",
    "Termalica",
    "Termalica Nieciecza",
  ],
  "Deportivo de La Coruña": ["Dep. La Coruña", "Deportivo La Coruña", "Depor"],
  "Eintracht Frankfurt": ["E. Frankfurt"],
  "Espérance de Tunis": ["ES Tunis", "Espérance Sportive de Tunis"],
  "Estudiantes de La Plata": ["Estudiantes LP"],
  "Go Ahead Eagles": ["GA Eagles"],
  "1. FC Köln": ["Koeln", "Cologne"],
  "KV Kortrijk": ["Kortrijk", "Kotrijk"],
  "Los Angeles FC": ["LAFC"],
  "Paris FC": [],
  "Paris Saint-Germain": ["PSG", "Paris SG"],
  "Philadelphia Union": ["Phidelphia Union"],
  "San Jose Earthquakes": ["SJ Earthquakes"],
  "Standard Liège": ["St. Liège", "Standard de Liège"],
  "SV Elversberg": ["Elversberg", "Elverberg"],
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
  ...shortenedTeams,
};
