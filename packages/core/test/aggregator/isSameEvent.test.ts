import { expect, test } from "vitest";
import { isSameEvent } from "../../src/aggregator/isSameEvent.ts";
import type { SportsEvent } from "../../src/domain/SportsEvent.ts";
import { buildEvent } from "../support/domainFixtures.ts";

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
    "different leagues",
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
  [
    // Aliases are not known here: only a smarter rule could match these.
    "an abbreviated name",
    withTeams("U. de Chile", "Colo-Colo"),
    withTeams("Universidad de Chile", "Colo-Colo"),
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
