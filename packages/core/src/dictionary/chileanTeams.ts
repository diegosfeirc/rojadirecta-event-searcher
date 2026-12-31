import type { TeamAliases } from "./teams.ts";

/**
 * The Primera División and the Primera B of Chile in 2027. The clubs of another
 * country also use `San Luis`, `Wanderers`, `Santa Cruz` and `Recoleta`, even
 * `Dep. Recoleta`, so they are no aliases.
 */
export const chileanTeams: TeamAliases = {
  "Audax Italiano": ["Audax"],
  Cobreloa: [],
  Cobresal: [],
  "Colo-Colo": [],
  "Coquimbo Unido": ["Coquimbo"],
  "Curicó Unido": ["Curicó"],
  "Deportes Antofagasta": ["Antofagasta", "Dep. Antofagasta", "D. Antofagasta"],
  "Deportes Concepción": ["Dep. Concepción", "D. Concepción"],
  "Deportes Copiapó": ["Copiapó", "Dep. Copiapó", "D. Copiapó"],
  "Deportes Iquique": ["Iquique", "Dep. Iquique", "D. Iquique"],
  "Deportes La Serena": ["La Serena", "Dep. La Serena", "D. La Serena"],
  "Deportes Limache": ["Limache", "Dep. Limache", "D. Limache"],
  "Deportes Puerto Montt": [
    "Puerto Montt",
    "Dep. Puerto Montt",
    "D. Puerto Montt",
  ],
  "Deportes Recoleta": [],
  "Deportes Santa Cruz": ["Dep. Santa Cruz", "D. Santa Cruz"],
  "Deportes Temuco": ["Temuco", "Dep. Temuco", "D. Temuco"],
  // "Everton" is also the English club: it means both on purpose.
  "Everton de Viña del Mar": [
    "Everton Viña del Mar",
    "Everton de Viña",
    "Everton",
  ],
  Huachipato: [],
  Magallanes: [],
  Ñublense: [],
  "O'Higgins": [],
  Palestino: [],
  "San Luis de Quillota": ["San Luis Quillota"],
  "San Marcos de Arica": ["San Marcos Arica"],
  "Santiago Wanderers": ["Stgo. Wanderers"],
  Trasandino: ["Trasandino de Los Andes"],
  "Unión Española": ["U. Española"],
  "Unión La Calera": ["U. La Calera", "La Calera"],
  "Unión San Felipe": ["U. San Felipe", "San Felipe"],
  "Universidad Católica": ["U. Católica", "Católica", "La Católica", "UC"],
  "Universidad de Chile": ["U. de Chile", "U. Chile", "La U"],
  "Universidad de Concepción": ["U. de Concepción", "U. Concepción", "UdeC"],
};
