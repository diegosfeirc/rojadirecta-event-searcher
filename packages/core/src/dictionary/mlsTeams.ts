import type { TeamAliases } from "./teams.ts";

/**
 * The MLS in 2027. A city is an alias only when it means no other club of
 * football: `Atlanta`, `Miami`, `San Jose` and `Vancouver` do, and `Portland`
 * or `Seattle` also have a women's club with another name.
 */
export const mlsTeams: TeamAliases = {
  "Atlanta United": [],
  "Austin FC": [],
  "CF Montréal": [],
  "Charlotte FC": [],
  "Chicago Fire": [],
  "Colorado Rapids": ["Colorado", "Rapids"],
  "Columbus Crew": ["Columbus", "Crew"],
  "D.C. United": [],
  "FC Cincinnati": [],
  "FC Dallas": [],
  "Houston Dynamo": [],
  "Inter Miami": ["Inter de Miami"],
  "LA Galaxy": ["Galaxy", "Los Angeles Galaxy"],
  "Los Angeles FC": ["LAFC"],
  "Minnesota United": ["Minnesota"],
  "Nashville SC": [],
  "New England Revolution": ["New England", "Revolution"],
  "New York City FC": ["NYCFC", "NYC FC"],
  "New York Red Bulls": [
    "Red Bulls",
    "NY Red Bulls",
    "Red Bull New York",
    "Red Bull NY",
  ],
  "Orlando City": [],
  "Philadelphia Union": ["Philadelphia", "Phidelphia Union"],
  "Portland Timbers": ["Timbers"],
  "Real Salt Lake": ["Salt Lake", "RSL"],
  "San Diego FC": [],
  "San Jose Earthquakes": ["Earthquakes", "SJ Earthquakes"],
  "Seattle Sounders": ["Sounders"],
  "Sporting Kansas City": ["Sporting KC"],
  "St. Louis City": [],
  "Toronto FC": [],
  "Vancouver Whitecaps": ["Whitecaps"],
};
