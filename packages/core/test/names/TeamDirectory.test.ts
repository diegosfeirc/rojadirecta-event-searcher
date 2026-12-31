import { describe, expect, test } from "vitest";
import type { Sport } from "../../src/domain/SportsEvent.ts";
import { TeamDirectory, teamDirectory } from "../../src/names/TeamDirectory.ts";

const teamOf = (name: string, sport: Sport) =>
  teamDirectory.find(name, sport).team?.name;

test.for<[string, Sport, string]>([
  ["Blazers", "basketball", "Portland Trail Blazers"],
  ["portland trail blazers", "basketball", "Portland Trail Blazers"],
  ["Pens", "ice-hockey", "Pittsburgh Penguins"],
  ["Commmanders", "american-football", "Washington Commanders"],
  ["Purude", "basketball", "Purdue"],
  ["Duke Blue Devils", "american-football", "Duke"],
  ["U. de Chile", "football", "Universidad de Chile"],
  ["OHiggins", "football", "O'Higgins"],
  ["FC Koln", "football", "1. FC Köln"],
  ["Paris", "football", "Paris FC"],
  ["Paris St. Germain", "football", "Paris Saint-Germain"],
  ["Colo-Colo Femenino", "football", "Colo-Colo"],
  ["Dep. Iquique", "football", "Deportes Iquique"],
  ["D. Copiapó", "football", "Deportes Copiapó"],
  ["San Luis de Quillota", "football", "San Luis de Quillota"],
  ["Cal St Fullerton", "basketball", "Cal State Fullerton"],
  ["UConn", "american-football", "UConn"],
  ["Miami", "basketball", "Miami (Florida)"],
  ["Man Utd", "football", "Manchester United"],
  ["Bayern München", "football", "Bayern Munich"],
  ["Hertha Berlin", "football", "Hertha BSC"],
  ["NYCFC", "football", "New York City FC"],
  ["Oakland A's", "baseball", "Athletics"],
  ["Alemania", "handball", "Germany"],
  ["Estados Unidos", "ice-hockey", "United States"],
  ["Ath. Bilbao", "football", "Athletic Club"],
  ["Arabia Saudí", "football", "Saudi Arabia"],
  ["Kazajstán", "football", "Kazakhstan"],
  ["Nueva Zelandia", "rugby", "New Zealand"],
  // Easy to swap for one another.
  ["Eslovaquia", "handball", "Slovakia"],
  ["Eslovenia", "handball", "Slovenia"],
  ["Suecia", "handball", "Sweden"],
  ["Suiza", "handball", "Switzerland"],
  ["Letonia", "handball", "Latvia"],
  ["Lituania", "handball", "Lithuania"],
  ["Islandia", "handball", "Iceland"],
  ["Irlanda", "handball", "Republic of Ireland"],
  ["Irlanda del Norte", "handball", "Northern Ireland"],
  ["Líbano", "handball", "Lebanon"],
  ["Libia", "handball", "Libya"],
  ["Corea del Norte", "handball", "North Korea"],
  ["Corea del Sur", "handball", "South Korea"],
  ["República Dominicana", "handball", "Dominican Republic"],
  ["Dominica", "handball", "Dominica"],
])("knows %s in %s", ([name, sport, expected]) => {
  expect(teamOf(name, sport)).toBe(expected);
});

test("keeps the sports apart", () => {
  expect(teamOf("Panthers", "ice-hockey")).toBe("Florida Panthers");
  expect(teamOf("Panthers", "american-football")).toBe("Carolina Panthers");
  expect(teamOf("Panthers", "tennis")).toBeUndefined();
});

test("does not know a team outside the dictionary", () => {
  expect(teamOf("Albany", "football")).toBeUndefined();
});

test("does not choose when an alias means two teams of a sport", () => {
  const directory = new TeamDirectory({
    football: [{ Georgia: [], "Racing Club": ["Racing"] }],
    basketball: [
      { Georgia: ["Georgia Bulldogs"] },
      { "Georgia (country)": ["Georgia"] },
    ],
  });

  expect(directory.find("Georgia", "basketball").team).toBeUndefined();
  expect(directory.find("Georgia Bulldogs", "basketball").team?.name).toBe(
    "Georgia",
  );
  expect(directory.find("Georgia", "football").team?.name).toBe("Georgia");
});

// A wrong alias can hide a match, so these stay out of the dictionary.
test.for<[Sport, string[]]>([
  // Several clubs have these names, or their sources shorten them like this.
  ["football", ["Racing", "Atlético", "Deportivo", "San Luis", "Santa Cruz"]],
  ["football", ["Rangers", "Wanderers", "Recoleta", "Dep. Recoleta"]],
  ["football", ["Atlanta", "Miami", "San Jose", "Vancouver", "Vancouver FC"]],
  // A club of Spain, and not the country Grenada. Two countries.
  ["football", ["Granada", "Corea"]],
  ["basketball", ["Loyola", "SDSU", "USF", "Seattle", "Wildcats"]],
])("knows no team in %s called %s", ([sport, names]) => {
  for (const name of names) expect(teamOf(name, sport)).toBeUndefined();
});

test("does not choose between the teams that share a name", () => {
  expect(teamOf("Everton", "football")).toBeUndefined();
  expect(teamOf("Everton de Viña", "football")).toBe("Everton de Viña del Mar");
});

describe("reserve teams", () => {
  test("knows the first team of a reserve team", () => {
    expect(teamDirectory.find("Colo-Colo B", "football")).toMatchObject({
      isReserve: true,
      team: { name: "Colo-Colo" },
    });
    expect(teamDirectory.find("Albany B", "football")).toMatchObject({
      isReserve: true,
      words: [{ text: "albany" }],
      team: undefined,
    });
  });

  test("knows that Willem II is a first team", () => {
    expect(teamDirectory.find("Willem II", "football")).toMatchObject({
      isReserve: false,
      team: { name: "Willem II" },
    });
  });
});
