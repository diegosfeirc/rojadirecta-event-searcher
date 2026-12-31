import { expect, test } from "vitest";
import {
  createSameEventRule,
  isSameEvent,
} from "../../src/aggregator/isSameEvent.ts";
import type { Sport, SportsEvent } from "../../src/domain/SportsEvent.ts";
import { buildEvent } from "../support/domainFixtures.ts";
import {
  rojadirectaEvents,
  stream2watchEvents,
} from "../support/sourceNames.ts";

const withTeams = (home: string, away: string) =>
  buildEvent({ teams: [home, away], title: `${home} - ${away}` });
const withTitle = (title: string) => buildEvent({ teams: undefined, title });
const startingAt = (time: string) =>
  buildEvent({ startsAt: new Date(`2026-12-12T${time}Z`) });

test.for<[string, SportsEvent, SportsEvent]>([
  ["equal events", buildEvent(), buildEvent()],
  [
    "punctuation and spaces",
    withTeams("Colo-Colo", "O'Higgins"),
    withTeams("Colo Colo", "OHiggins"),
  ],
  [
    "accents and case",
    withTeams("Unión Española", "Ñublense"),
    withTeams("UNION ESPANOLA", "nublense"),
  ],
  [
    "accents written as separate characters",
    withTeams("Atle\u0301tico", "Betis"),
    withTeams("Atl\u00e9tico", "Betis"),
  ],
  [
    "teams in the other order",
    withTeams("Lakers", "Celtics"),
    withTeams("Celtics", "Lakers"),
  ],
  [
    "a name that contains the letters of a placeholder",
    withTeams("KTBA Outback", "Tbada Football"),
    withTeams("KTBA OUTBACK", "Tbada Football"),
  ],
  [
    "names in Cyrillic",
    withTeams("Спартак", "Зенит"),
    withTeams("СПАРТАК", "Зенит"),
  ],
  [
    "a start 30 minutes later",
    startingAt("15:00:00.000"),
    startingAt("15:30:00.000"),
  ],
  [
    "a start 30 minutes earlier",
    startingAt("15:30:00.000"),
    startingAt("15:00:00.000"),
  ],
  [
    "titles, when neither has teams",
    withTitle("Monaco Grand Prix"),
    withTitle("MONACO: Grand Prix"),
  ],
  [
    "titles, when only one has teams",
    withTeams("Albany", "Syracuse"),
    withTitle("Albany – Syracuse"),
  ],
  [
    "an abbreviated name",
    withTeams("U. de Chile", "Colo-Colo"),
    withTeams("Universidad de Chile", "Colo-Colo"),
  ],
  [
    "different leagues that nobody knows",
    buildEvent({ league: "Primera" }),
    buildEvent({ league: "Chile: 1ª División" }),
  ],
  [
    "the sport other",
    buildEvent({ sport: "other" }),
    buildEvent({ sport: "other" }),
  ],
])("the same event: %s", ([, a, b]) => {
  expect(isSameEvent(a, b)).toBe(true);
  expect(isSameEvent(b, a)).toBe(true);
});

test.for<[string, SportsEvent, SportsEvent]>([
  ["31 minutes apart", startingAt("15:00:00"), startingAt("15:31:00")],
  [
    "just over 30 minutes apart",
    startingAt("15:00:00.000"),
    startingAt("15:30:00.001"),
  ],
  ["another sport", buildEvent(), buildEvent({ sport: "handball" })],
  ["other against football", buildEvent({ sport: "other" }), buildEvent()],
  [
    "the women's team",
    withTeams("Chile", "Peru"),
    withTeams("Chile (W)", "Peru (W)"),
  ],
  [
    "only one team in common",
    withTeams("Albany", "Syracuse"),
    withTeams("Albany", "Boston"),
  ],
  [
    "one team on both sides",
    withTeams("Albany", "Syracuse"),
    withTeams("Albany", "Albany"),
  ],
  [
    "names in different alphabets",
    withTeams("Спартак", "Зенит"),
    withTeams("Динамо", "Зенит"),
  ],
  ["names without letters", withTeams("?", "-"), withTeams("?", "-")],
  ["TBD teams", withTeams("TBD", "TBD"), withTeams("TBD", "TBD")],
  [
    "one team still unknown",
    withTeams("Albany", "T.B.A."),
    withTeams("Albany", "TBA"),
  ],
  [
    "teams por definir",
    withTeams("Por definir", "Albany"),
    withTeams("Por Definir", "Albany"),
  ],
  ...["T. B. D.", "T B D", "Por-definir", "PorDefinir"].map(
    (name): [string, SportsEvent, SportsEvent] => [
      `a team called ${name}`,
      withTeams(name, "Albany"),
      withTeams(name, "Albany"),
    ],
  ),
  ["a placeholder title", withTitle("TBD"), withTitle("TBD")],
  ["a title without letters", withTitle("***"), withTitle("***")],
  [
    "teams por confirmar",
    withTeams("Por confirmar", "Albany"),
    withTeams("Por confirmar", "Albany"),
  ],
  ...["TBD vs TBD", "TBD/TBD", "TBD-TBD", "T.B.A. x T.B.A.", "TBD at TBD"].map(
    (title): [string, SportsEvent, SportsEvent] => [
      `the title ${title}`,
      withTitle(title),
      withTitle(title),
    ],
  ),
  [
    "a title with one unknown side",
    withTitle("Albany - Por definir"),
    withTitle("Albany - Por definir"),
  ],
  [
    "different titles",
    withTitle("Monaco Grand Prix"),
    withTitle("Monza Grand Prix"),
  ],
])("different events: %s", ([, a, b]) => {
  expect(isSameEvent(a, b)).toBe(false);
  expect(isSameEvent(b, a)).toBe(false);
});

/** `Home - Away`, and the league when it matters. */
type Listing = [names: string, league?: string];

const listed = (sport: Sport, [names, league]: Listing) => {
  const [home = "", away = ""] = names.split(" - ");
  return buildEvent({ sport, title: names, teams: [home, away], league });
};

test.for<[Sport, Listing, Listing]>([
  [
    "basketball",
    ["Blazers - Hawks", "NBA"],
    ["Portland Trail Blazers - Atlanta Hawks", "NBA"],
  ],
  [
    "basketball",
    ["Blazers - Hawks", "NBA"],
    ["Atlanta Hawks - Portland Trail Blazers", "NBA Cup"],
  ],
  [
    "basketball",
    ["Purude - Iowa State", "NCAA"],
    ["Iowa State Cyclones - Purdue Boilermakers", "College Basketball"],
  ],
  [
    "ice-hockey",
    ["Pens - Leafs"],
    ["Toronto Maple Leafs - Pittsburgh Penguins"],
  ],
  [
    "american-football",
    ["Titans - Commmanders"],
    ["Washington Commanders - Tennessee Titans"],
  ],
  [
    "football",
    ["Elche - Atl. Madrid", "Spain Primera Division"],
    ["Elche CF - Atlético de Madrid", "La Liga"],
  ],
  [
    "football",
    ["Paris St. Germain - Lorient", "France Ligue 1"],
    ["PSG - FC Lorient", "Ligue 1"],
  ],
  [
    "football",
    ["Koln - Elverberg", "German Bundesliga"],
    ["1. FC Köln - SV Elversberg", "Germany Bundesliga"],
  ],
  [
    "football",
    ["Mainz - Union Berlin"],
    ["1. FSV Mainz 05 - 1. FC Union Berlin"],
  ],
  ["football", ["Mainz 05 - Hoffenheim"], ["1. FSV Mainz 05 - Hoffenheim"]],
  ["football", ["Bochum - 1. FC Heidenheim"], ["Bochum - Heidenheim 1846"]],
  ["football", ["Hannover - Hertha"], ["Hannover 96 - Hertha"]],
  [
    "football",
    ["England - Ukraine", "FIFA Women's World Cup Qualifying"],
    ["England Women - Ukraine Women", "World Cup Qualifiers"],
  ],
  [
    "football",
    ["Barcelona - Espanyol", "Liga F"],
    ["Barcelona Femení - Espanyol", "Copa Catalunya"],
  ],
  [
    "football",
    ["Romania - Cameroon", "FIFA U17 World Cup"],
    ["Romania U17 - Cameroon U17", "Youth"],
  ],
  [
    "football",
    ["Atalanta - Monza", "Italy Primavera 1"],
    ["Atalanta U20 - Monza U20", "Youth"],
  ],
  ["football", ["Widzew Lodz - Zaglebie"], ["Widzew Łódź - Zagłębie Lubin"]],
  [
    "football",
    ["U. de Chile - U. La Calera"],
    ["Universidad de Chile - Unión La Calera"],
  ],
  [
    "football",
    ["Excelsior - Willem II"],
    ["SBV Excelsior - Willem II Tilburg"],
  ],
  ["football", ["Ebro - Espanyol B"], ["CD Ebro - RCD Espanyol B"]],
  // The short names of Rojadirecta and the long ones of stream2watch.
  [
    "basketball",
    ["Wolves - Warriors", "NBA"],
    ["Minnesota Timberwolves - Golden State Warriors", "NBA"],
  ],
  [
    "basketball",
    ["76ers - Clippers", "NBA"],
    ["Philadelphia 76ers - LA Clippers", "NBA"],
  ],
  [
    "basketball",
    ["Miss. Valley St. - Texas Tech", "NCAA"],
    [
      "Mississippi Valley State Delta Devils - Texas Tech Red Raiders",
      "College Basketball",
    ],
  ],
  [
    "basketball",
    ["Gardner Webb - Kentucky", "NCAA"],
    ["Gardner-Webb Runnin' Bulldogs - Kentucky Wildcats", "College Basketball"],
  ],
  [
    "basketball",
    ["Washington St - LSU", "NCAA"],
    ["Washington State Cougars - LSU Tigers", "College Basketball"],
  ],
  [
    "basketball",
    ["Cal St Fullerton - BYU", "NCAA"],
    ["BYU Cougars - Cal State Fullerton Titans", "College Basketball"],
  ],
  [
    "american-football",
    ["Duke - Arizona", "NCAA"],
    ["Duke Blue Devils - Arizona Wildcats", "College Football"],
  ],
  [
    "american-football",
    ["Penn St. - Kentucky", "NCAA"],
    ["Penn State Nittany Lions - Kentucky Wildcats", "College Football"],
  ],
  ["basketball", ["Georgia - Duke"], ["Georgia Bulldogs - Duke Blue Devils"]],
  // The country, which basketball only knows as the college.
  ["basketball", ["Georgia - Spain"], ["Georgia - España"]],
  // Both names differ, so neither would be certain without the dictionary.
  ["football", ["Man City - Man Utd"], ["Manchester City - Manchester United"]],
  [
    "football",
    ["Newcastle - Tottenham"],
    ["Newcastle United - Tottenham Hotspur"],
  ],
  [
    "football",
    ["Hamburger - Bayern Munich"],
    ["Hamburger SV - FC Bayern München"],
  ],
  [
    "football",
    ["New England - Columbus Crew"],
    ["New England Revolution - Columbus"],
  ],
  ["football", ["Everton - Palestino"], ["Everton de Viña - CD Palestino"]],
  [
    "football",
    ["Dep. Iquique - Dep. Copiapo", "Chile Primera B"],
    ["Deportes Iquique - Deportes Copiapó", "Primera B de Chile"],
  ],
  ["baseball", ["Yankees - Red Sox"], ["New York Yankees - Boston Red Sox"]],
  ["handball", ["Hungary - Germany"], ["Hungría - Alemania"]],
  ["tennis", ["A. Zverev - C. Alcaraz"], ["Alexander Zverev - Carlos Alcaraz"]],
])("the same event in %s: %s and %s", ([sport, a, b]) => {
  expect(isSameEvent(listed(sport, a), listed(sport, b))).toBe(true);
  expect(isSameEvent(listed(sport, b), listed(sport, a))).toBe(true);
});

test.for<[Sport, Listing, Listing]>([
  ["basketball", ["Michigan - Iowa"], ["Michigan State - Iowa State"]],
  ["basketball", ["Michigan - Duke"], ["Michigan State - Duke"]],
  ["american-football", ["Texas - Georgia"], ["Texas Tech - Georgia"]],
  ["basketball", ["Miss. State - Duke"], ["Missouri State - Duke"]],
  ["basketball", ["Miami - Duke"], ["Miami (OH) - Duke"]],
  ["basketball", ["Georgia - Duke"], ["Georgia Tech - Duke"]],
  ["basketball", ["Georgia - Duke"], ["Georgia State - Duke"]],
  ["basketball", ["USC - Duke"], ["South Carolina - Duke"]],
  ["american-football", ["Texas - Duke"], ["Texas A&M - Duke"]],
  ["american-football", ["Texas - Duke"], ["Texas State - Duke"]],
  ["american-football", ["Texas A&M - Duke"], ["Texas St. - Duke"]],
  ["american-football", ["Washington - Duke"], ["Washington St. - Duke"]],
  ["basketball", ["Loyola Chicago - Duke"], ["Loyola Maryland - Duke"]],
  ["football", ["Man City - Chelsea"], ["Manchester United - Chelsea"]],
  [
    "football",
    ["Everton - Santiago Wanderers"],
    ["Everton - Wolverhampton Wanderers"],
  ],
  [
    "football",
    ["Everton - Santiago Wanderers", "Copa Chile"],
    ["Everton - Wolverhampton Wanderers", "FA Cup"],
  ],
  ["football", ["Inter - Lazio"], ["AC Milan - Lazio"]],
  ["football", ["Niger - Mali"], ["Nigeria - Mali"]],
  ["football", ["Congo - Mali"], ["DR Congo - Mali"]],
  ["football", ["Guinea - Mali"], ["Equatorial Guinea - Mali"]],
  // Without a dictionary, two teams that only look alike are not enough.
  ["volleyball", ["Michigan - Iowa"], ["Michigan State - Iowa State"]],
  ["football", ["Brest - Paris"], ["Brest - Paris Saint-Germain"]],
  ["football", ["Ebro - Espanyol"], ["Ebro - Espanyol B"]],
  ["football", ["Limache - U. Catolica"], ["Limache - U. de Chile"]],
  ["football", ["Chile - Peru"], ["Chile (W) - Peru"]],
  ["football", ["Chile - Peru"], ["Chile - Peru", "Women's Friendly Match"]],
  [
    "football",
    ["Barcelona - Espanyol", "Spain Primera Division"],
    ["Barcelona Femení - Espanyol", "Copa Catalunya"],
  ],
  ["football", ["Chile - Peru"], ["Chile U20 - Peru U20"]],
  ["football", ["Leeds U9 - Liverpool"], ["Leeds - Liverpool"]],
  ["football", ["Chile U17 - Peru U17"], ["Chile U20 - Peru U20"]],
  ["football", ["Al Ahly - Al Hilal"], ["Al Ahli - Al Hilal"]],
  [
    "football",
    ["Al Ahli - Al Hilal", "CAF African Champions League"],
    ["Al Ahli - Al Hilal", "Saudi Professional League"],
  ],
  [
    "football",
    ["Genoa - Parma", "Italy Primavera 1"],
    ["Genoa - Parma", "Italy Serie A"],
  ],
  // The league is unknown to the dictionary, but the first one still is of juniors.
  [
    "football",
    ["Genoa - Parma", "Italy Primavera 1"],
    ["Genoa - Parma", "Serie A"],
  ],
  ["basketball", ["Miami - TBD"], ["Miami - TBD"]],
])("different events in %s: %s and %s", ([sport, a, b]) => {
  expect(isSameEvent(listed(sport, a), listed(sport, b))).toBe(false);
  expect(isSameEvent(listed(sport, b), listed(sport, a))).toBe(false);
});

test("two leagues with one name are different leagues", () => {
  const listedIn = (league: string, leagueCountry?: string) =>
    buildEvent({ league, leagueCountry });

  expect(
    isSameEvent(listedIn("Bundesliga", "DE"), listedIn("Bundesliga", "AT")),
  ).toBe(false);
  expect(
    isSameEvent(listedIn("Bundesliga", "DE"), listedIn("Austria Bundesliga")),
  ).toBe(false);
  expect(
    isSameEvent(listedIn("Bundesliga", "DE"), listedIn("German Bundesliga")),
  ).toBe(true);
  // Nobody knows which one this is, so the league says nothing.
  expect(
    isSameEvent(listedIn("Bundesliga"), listedIn("Austria Bundesliga")),
  ).toBe(true);
});

test("titles that only look alike are different events", () => {
  expect(
    isSameEvent(
      withTitle("F1 GP Qatar Practice 2"),
      withTitle("F1 GP Qatar Practice 3"),
    ),
  ).toBe(false);
});

test("among all the real events, only the same matches match", () => {
  // At one same time, so that nothing but the names keeps them apart.
  const events = [...rojadirectaEvents, ...stream2watchEvents].map((event) => ({
    ...event,
    startsAt: new Date("2026-12-12T15:00:00Z"),
  }));
  const matches = events.flatMap((a, index) =>
    events
      .slice(index + 1)
      .filter((b) => a.title !== b.title && isSameEvent(a, b))
      .map((b) => `${a.title} = ${b.title}`),
  );

  expect([...new Set(matches)].sort()).toEqual([
    "Bruins - Devils = Boston Bruins vs. New Jersey Devils",
    "Cali - America = Cali - America de Cali",
    "Chicago Fire - Charlotte = Charlotte - Chicago Fire",
    "Knicks - Heat = Heat - Knicks",
    "Koln - Elverberg = FC Koln - Elversberg",
    "Lightning - Senators = Senators - Lightning",
    "NFL Redzone = NFL RedZone",
    "Nashville - Cincinnati = Cincinnati - Nashville",
    "Oilers - Kraken = Kraken - Oilers",
    "Ramat Hasharon - PAOK = PAOK - Ramat Hasharon",
    "Whitecaps - Real Salt Lake = Real Salt Lake - Vancouver Whitecaps",
    "Zurich - Grasshopper = Zurich - Grasshoppers",
  ]);
});

test("the threshold decides how alike the second team must be", () => {
  const a = withTeams("Albany", "Kuressaare");
  const b = withTeams("Albany", "Kuresare");

  expect(isSameEvent(a, b)).toBe(true);
  expect(createSameEventRule({ nameThreshold: 0.9 })(a, b)).toBe(false);
});

test.for([-1, 1.5, NaN])("rejects the threshold %d", (nameThreshold) => {
  expect(() => createSameEventRule({ nameThreshold })).toThrow(RangeError);
});
