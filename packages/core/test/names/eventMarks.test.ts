import { expect, test } from "vitest";
import { eventMarks } from "../../src/names/eventMarks.ts";
import { buildEvent } from "../support/domainFixtures.ts";

const NONE = { women: false, ages: [] };
const WOMEN = { women: true, ages: [] };

test("an event without marks has none", () => {
  expect(eventMarks(buildEvent())).toEqual(NONE);
  expect(
    eventMarks(buildEvent({ teams: undefined, league: undefined })),
  ).toEqual(NONE);
});

test("reads the names, the league and the title", () => {
  expect(eventMarks(buildEvent({ teams: ["Chile (W)", "Peru"] }))).toEqual(
    WOMEN,
  );
  expect(eventMarks(buildEvent({ league: "Women's Cup" }))).toEqual(WOMEN);
  expect(eventMarks(buildEvent({ title: "Final Femenina" }))).toEqual(WOMEN);
});

test("does not read a mark across two texts", () => {
  expect(
    eventMarks(buildEvent({ teams: ["Alianza U", "20 de Mayo"] })),
  ).toEqual(NONE);
});

test("knows the leagues that do not write their marks", () => {
  expect(eventMarks(buildEvent({ league: "Liga F" }))).toEqual(WOMEN);
  expect(eventMarks(buildEvent({ league: "WSL" }))).toEqual(WOMEN);
  expect(eventMarks(buildEvent({ league: "Italy Primavera 1" }))).toEqual({
    women: false,
    ages: ["20"],
  });
});

test("does not take a league of another country for the one it knows", () => {
  expect(
    eventMarks(buildEvent({ league: "WSL", leagueCountry: "GB-ENG" })),
  ).toEqual(WOMEN);
  expect(
    eventMarks(buildEvent({ league: "WSL", leagueCountry: "CL" })),
  ).toEqual(NONE);
});

test("counts each age once", () => {
  expect(
    eventMarks(
      buildEvent({
        teams: ["Romania U17", "Cameroon U-17"],
        league: "FIFA U17 World Cup",
      }),
    ),
  ).toEqual({ women: false, ages: ["17"] });
});
