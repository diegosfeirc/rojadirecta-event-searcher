import { describe, expect, test } from "vitest";
import type { Sport, SportsEvent } from "../../src/domain/SportsEvent.ts";
import { searchEvents } from "../../src/search/searchEvents.ts";
import { buildEvent } from "../support/domainFixtures.ts";
import {
  rojadirectaEvents,
  stream2watchEvents,
} from "../support/sourceNames.ts";

const match = (
  names: string,
  league = "Friendly",
  sport: Sport = "football",
) => {
  const [home, away] = names.split(" - ");
  return buildEvent({
    sport,
    title: names,
    teams: home && away ? [home, away] : undefined,
    league,
  });
};
const titlesOf = (events: SportsEvent[]) => events.map(({ title }) => title);
const search = (events: SportsEvent[], query: string) =>
  titlesOf(searchEvents(events, query));

const realEvents = [...rojadirectaEvents, ...stream2watchEvents];

test.for(["", "   ", "?!"])("the query %j gives every event", (query) => {
  const events = [match("Albany - Syracuse"), match("Boston - Utica")];

  expect(searchEvents(events, query)).toEqual(events);
  expect(searchEvents(events, query)).not.toBe(events);
});

test.for<[string, string]>([
  ["a team", "syracuse"],
  ["the start of a word", "syra"],
  ["accents and case", "SÝRACUSE"],
  ["both teams", "albany syracuse"],
  ["both teams in the other order", "Syracuse vs. Albany"],
  ["a team and the league", "albany cup"],
  ["words between the teams", "albany contra syracuse"],
  ["a name written together", "newyorkempire"],
  ["a typo", "syracsue"],
])("finds by %s", ([, query]) => {
  const wanted = match("Albany - Syracuse", "New York Empire Cup");

  expect(searchEvents([match("Boston - Utica"), wanted], query)).toEqual([
    wanted,
  ]);
});

test("finds an event without teams by its title", () => {
  const race = match("F1 GP Qatar Qualifying", "Formula 1", "motorsport");

  expect(search([match("Albany - Syracuse"), race], "qatar")).toEqual([
    race.title,
  ]);
});

test("finds a saint while the word is still being typed", () => {
  const saint = match("St. Mirren - Hearts");

  for (const query of ["sai", "saint", "saint mirren", "st mirren"]) {
    expect(searchEvents([match("Albany - Syracuse"), saint], query)).toEqual([
      saint,
    ]);
  }
});

test("needs every word of the query", () => {
  expect(search([match("Albany - Syracuse")], "albany boston")).toEqual([]);
});

test("only the first 100 characters of a query count", () => {
  const events = [match("Albany - Syracuse")];

  expect(search(events, `${"syracuse".padEnd(100)}boston`)).toHaveLength(1);
  expect(search(events, `${"syracuse".padEnd(94)}boston`)).toEqual([]);
});

test("a query of only ignored words still searches them", () => {
  expect(
    search([match("Albany - Syracuse"), match("Malcolm X - Utica")], "x"),
  ).toEqual(["Malcolm X - Utica"]);
});

describe("other names of teams and leagues", () => {
  test.for<[string, string, Sport]>([
    ["portland", "Blazers - Hawks", "basketball"],
    ["sixers", "Pacers - 76ers", "basketball"],
    ["psg", "Paris St. Germain - Lorient", "football"],
    ["saint germain", "Paris St. Germain - Lorient", "football"],
    ["la u", "U. de Chile - Cobresal", "football"],
    ["colocolo", "Cobresal - Colo Colo", "football"],
    ["alemania", "Latvia - Germany", "basketball"],
    ["estados unidos", "USA - Mexico", "football"],
  ])("%s finds %s", ([query, names, sport]) => {
    expect(
      search(
        [match("Albany - Syracuse", "Cup", sport), match(names, "Cup", sport)],
        query,
      ),
    ).toEqual([names]);
  });

  test.for<[string, string]>([
    ["alemania", "German Bundesliga"],
    ["españa", "Spain Primera Division"],
    ["laliga", "Spanish Primera Division"],
    ["spain", "LaLiga"],
    ["femenino", "Liga F"],
    ["femenina", "Women's Cup"],
  ])("%s finds the league %s", ([query, league]) => {
    expect(
      search(
        [match("Albany - Syracuse"), match("Boston - Utica", league)],
        query,
      ),
    ).toEqual(["Boston - Utica"]);
  });
});

describe("short words", () => {
  const events = [
    match("Colo Colo - La Serena"),
    match("U. de Chile - Cobresal"),
    match("Al Ahly - Zamalek"),
    match("U. Catolica - U. de Concepcion"),
    match("Lazio - Sassuolo"),
  ];

  // Without results in the middle, a search box would blink while someone types.
  test.for<[string, string[]]>([
    ["la s", ["Colo Colo - La Serena"]],
    ["la se", ["Colo Colo - La Serena"]],
    ["u de", ["U. de Chile - Cobresal", "U. Catolica - U. de Concepcion"]],
    ["u de ch", ["U. de Chile - Cobresal"]],
    ["al ah", ["Al Ahly - Zamalek"]],
    ["la u", ["U. de Chile - Cobresal"]],
    // The start of two words, but of no name.
    ["se la", []],
    // Without "vs" they would have to be one name.
    ["la u uc", []],
  ])("%s", ([query, expected]) => {
    expect(search(events, query)).toEqual(expected);
  });

  test("can start a title without teams", () => {
    expect(search([match("El Go Final")], "el go")).toEqual(["El Go Final"]);
  });

  test("words of three letters can be in several names", () => {
    expect(search([match("New York - Cali")], "cal new")).toHaveLength(1);
  });
});

test("only long words are joined when they are repeated", () => {
  expect(
    search([match("U. de Chile - U. Catolica")], "la u u catolica"),
  ).toHaveLength(1);
});

describe("a query with two sides", () => {
  const events = [
    match("U. de Chile - Colo Colo"),
    match("U. Catolica - U. de Chile"),
    match("Colo Colo - U. Catolica"),
    match("Union La Calera - Cobresal"),
    match("Cali - Bucaramanga", "Colombia Primera Division"),
  ];

  test.for<[string, string[]]>([
    ["la u vs uc", ["U. Catolica - U. de Chile"]],
    ["uc contra la u", ["U. Catolica - U. de Chile"]],
    ["la u v uc", ["U. Catolica - U. de Chile"]],
    ["la u x uc", ["U. Catolica - U. de Chile"]],
    ["colo colo vs la u", ["U. de Chile - Colo Colo"]],
    ["colo colo vs. uc", ["Colo Colo - U. Catolica"]],
    ["cobresal vs calera", ["Union La Calera - Cobresal"]],
    ["la u vs cali", []],
    // Still being typed.
    ["colo colo vs", ["U. de Chile - Colo Colo", "Colo Colo - U. Catolica"]],
    ["colo colo vs cat", ["Colo Colo - U. Catolica"]],
    ["vs la u", ["U. de Chile - Colo Colo", "U. Catolica - U. de Chile"]],
  ])("%s", ([query, expected]) => {
    expect(search(events, query)).toEqual(expected);
  });

  test.for<[string, string[]]>([
    ["madrid vs atletico", ["Real Madrid - Atl. Madrid"]],
    ["atletico vs madrid", ["Real Madrid - Atl. Madrid"]],
    ["getafe vs madrid", ["Getafe - Atl. Madrid"]],
    ["madrid vs madrid", ["Real Madrid - Atl. Madrid"]],
  ])("each side is another team: %s", ([query, expected]) => {
    const matches = [
      match("Getafe - Atl. Madrid"),
      match("Real Madrid - Atl. Madrid"),
    ];

    expect(search(matches, query)).toEqual(expected);
  });

  test("the league and the women are of both sides", () => {
    const women = match("Barcelona - Real Madrid", "Liga F");
    const men = match("Barcelona - Real Madrid", "LaLiga");

    for (const query of [
      "barcelona femenino vs real",
      "barcelona vs real femenino",
      "barcelona vs liga f",
    ]) {
      expect(searchEvents([men, women], query)).toEqual([women]);
    }
  });

  test("a name that has a separator inside can still be found", () => {
    const events = [match("Malcolm X United - Albany")];

    expect(search(events, "malcolm x united vs albany")).toHaveLength(1);
  });

  test("an event without teams is searched whole", () => {
    expect(search([match("Albany and Utica")], "utica vs albany")).toEqual([
      "Albany and Utica",
    ]);
  });

  test("the best of the two ways to pair the teams counts", () => {
    const weaker = match("Realeza - Reading");
    const better = match("Realeza - Real Betis");

    expect(searchEvents([weaker, better], "real vs re")).toEqual([
      better,
      weaker,
    ]);
  });

  test("a whole word on one side breaks a tie", () => {
    const weaker = match("Realeza Club - Utica");
    const better = match("Real Betis - Utica");

    expect(searchEvents([weaker, better], "real vs utica")).toEqual([
      better,
      weaker,
    ]);
  });

  test("the best match of both sides goes first", () => {
    const castilla = match("Real Madrid Castilla - Barcelona");
    const first = match("Barcelona - Real Madrid");

    expect(searchEvents([castilla, first], "real madrid vs barcelona")).toEqual(
      [first, castilla],
    );
  });

  test("among the real events, only the matches of both teams", () => {
    expect(search(realEvents, "colo colo vs uc")).toEqual([
      "Colo Colo - U. Catolica",
    ]);
    expect(search(realEvents, "la u vs uc")).toEqual([]);
  });
});

test("finds a normalized league by its country, and not its namesake", () => {
  const german = buildEvent({ league: "Bundesliga", leagueCountry: "DE" });
  const austrian = buildEvent({ league: "Bundesliga", leagueCountry: "AT" });

  for (const query of ["bundesliga alemania", "germany", "german bundesliga"]) {
    expect(searchEvents([austrian, german], query)).toEqual([german]);
  }
  expect(searchEvents([austrian, german], "bundesliga")).toHaveLength(2);
});

describe("typos", () => {
  test("short words must be exact", () => {
    const pens = match("Pens - Stars", "NHL", "ice-hockey");

    expect(search([pens], "lens")).toEqual([]);
    expect(search([pens, match("Lens - Nice")], "lens")).toEqual([
      "Lens - Nice",
    ]);
  });

  test("a word that some event has is not a typo", () => {
    const events = [match("Australia - Fiji"), match("Austria - Malta")];

    expect(search(events, "austria")).toEqual(["Austria - Malta"]);
    expect(search(events, "austria fiji")).toEqual([]);
  });

  test("a word of five letters can be a typo", () => {
    expect(search([match("Leeds - Hull")], "leedz")).toEqual(["Leeds - Hull"]);
  });

  test("a word exactly on the threshold counts", () => {
    // 2 of its 8 letters are missing: 0.75.
    expect(search([match("Albany - Syracuse")], "syrace")).toHaveLength(1);
  });

  test("by default, two wrong letters of seven are too many", () => {
    expect(search([match("Chelsea - Hull")], "chalsia")).toEqual([]);
  });

  test("the threshold decides how alike a word must be", () => {
    const events = [match("Albany - Syracuse")];

    expect(searchEvents(events, "siracusa")).toHaveLength(1);
    expect(searchEvents(events, "siracusa", { threshold: 0.9 })).toEqual([]);
  });

  test.for([-1, 1.5, NaN])("rejects the threshold %d", (threshold) => {
    expect(() => searchEvents([], "", { threshold })).toThrow(RangeError);
  });
});

describe("order", () => {
  test("a whole name goes first, then one name with every word, then the rest", () => {
    const events = [
      match("Real Betis - Atl. Madrid"),
      match("Real Madrid Castilla - Utica"),
      match("Real Madrid - Boston"),
    ];

    expect(search(events, "real madrid")).toEqual([
      "Real Madrid - Boston",
      "Real Madrid Castilla - Utica",
      "Real Betis - Atl. Madrid",
    ]);
  });

  test("a whole word goes before the start of a word", () => {
    const events = [match("Romania - Malta"), match("Roma - Lazio")];

    expect(search(events, "roma lazio")).toEqual(["Roma - Lazio"]);
    expect(search(events, "roma")).toEqual(["Roma - Lazio", "Romania - Malta"]);
  });

  test("ties keep the order they came in", () => {
    const events = ["B - Utica", "A - Utica", "C - Utica"].map((names) =>
      match(names),
    );

    expect(searchEvents(events, "utica")).toEqual(events);
  });
});

describe("among all the real events", () => {
  const teamsOf = (query: string) => search(realEvents, query);

  test.for(["la s", "la se", "u de", "u de ch", "al ah"])(
    "%s finds something",
    (query) => {
      expect(teamsOf(query)).not.toEqual([]);
    },
  );

  test("lens finds only Lens", () => {
    expect(teamsOf("lens")).not.toHaveLength(0);
    for (const title of teamsOf("lens")) expect(title).toMatch(/\bLens\b/);
  });

  test("austria does not find Australia", () => {
    expect(teamsOf("austria")).not.toHaveLength(0);
    for (const title of teamsOf("austria")) {
      expect(title).not.toContain("Australia");
    }
  });

  test("mali finds nothing, because Mali does not play", () => {
    expect(teamsOf("mali")).toEqual([]);
  });

  test.for(["colo colo", "Colo-Colo", "colocolo"])(
    "%s finds only Colo-Colo, and not Colombia or Colorado",
    (query) => {
      expect(teamsOf(query)).toEqual([
        "Colo Colo - U. Catolica",
        "Colo Colo - La Serena",
        "Cobresal - Colo Colo",
      ]);
    },
  );

  test("la u finds only Universidad de Chile", () => {
    expect(teamsOf("la u")).toEqual(["U. de Chile - U. La Calera"]);
  });

  test("f1 gp finds the races, because a number is not a short word", () => {
    expect(teamsOf("f1 gp")).toContain("F1 GP Qatar Qualifying");
  });

  test("la liga starts with every match of LaLiga", () => {
    const isLaLiga = searchEvents(realEvents, "la liga").map(
      ({ league = "" }) => /^Spa(?:in|nish) Primera/.test(league),
    );
    const count = realEvents.filter(({ league = "" }) =>
      /^Spa(?:in|nish) Primera/.test(league),
    ).length;

    expect(count).toBeGreaterThan(10);
    expect(isLaLiga.slice(0, count)).not.toContain(false);
  });

  test("barcelona y real madrid finds only a match of both", () => {
    expect(teamsOf("barcelona y real madrid")).toEqual([]);
    expect(
      search(
        [...realEvents, match("Real Madrid - Barcelona")],
        "barcelona y real madrid",
      ),
    ).toEqual(["Real Madrid - Barcelona"]);
  });
});
