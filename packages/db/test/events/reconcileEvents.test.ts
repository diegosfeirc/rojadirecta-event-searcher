import type { SourceRun, SportsEvent } from "@event-searcher/core";
import { describe, expect, test } from "vitest";
import { reconcileEvents } from "../../src/events/reconcileEvents.ts";
import type { StoredEvent } from "../../src/events/storedEvent.ts";
import {
  at,
  buildEvent,
  buildOtherEvent,
  DAY,
  failedRun,
  NOW,
  okRun,
  refs,
} from "../support/domainFixtures.ts";

const FIRST = "00000000-0000-4000-8000-000000000001";
const SECOND = "00000000-0000-4000-8000-000000000002";

const stored = (overrides: Partial<StoredEvent> = {}): StoredEvent => ({
  ...buildEvent(),
  id: FIRST,
  ...overrides,
});

/** Reconciles as the store does, with ids that say the order of the new events. */
const reconcile = (
  events: SportsEvent[],
  runs: SourceRun[],
  known: StoredEvent[],
  { range = DAY, now = NOW } = {},
) => {
  let created = 0;
  return reconcileEvents({ events, runs }, known, {
    range,
    now,
    createId: () => `new-${String(++created)}`,
  });
};

const NOTHING = { inserted: [], updated: [], merged: [], withdrawn: [] };

describe("recognizing a stored event", () => {
  test("gives a new id to an event it has never seen", () => {
    const event = buildEvent();

    expect(reconcile([event], [okRun("site-a")], [])).toMatchObject({
      ...NOTHING,
      inserted: [{ ...event, id: "new-1" }],
    });
  });

  test("changes nothing when the answer is the same", () => {
    expect(
      reconcile([buildEvent()], [okRun("site-a")], [stored()]),
    ).toMatchObject(NOTHING);
  });

  test("keeps the id when the one of the domain changes but a reference is shared", () => {
    const known = stored({ sources: refs("site-a:1", "site-b:1") });
    const event = buildEvent({
      id: "site-b:1",
      title: "Albany v Syracuse",
      sources: refs("site-b:1"),
    });

    expect(
      reconcile([event], [failedRun("site-c"), okRun("site-b")], [known]),
    ).toMatchObject({
      ...NOTHING,
      updated: [{ id: FIRST, title: "Albany v Syracuse" }],
    });
  });

  test.each([
    ["later", at("15:15")],
    ["earlier", at("14:45")],
  ])(
    "takes a match that its source moved 15 minutes %s for the same one",
    (_, startsAt) => {
      const moved = buildEvent({ startsAt, sources: refs("site-a:2") });

      expect(reconcile([moved], [okRun("site-a")], [stored()])).toMatchObject({
        ...NOTHING,
        updated: [{ id: FIRST, startsAt, sources: refs("site-a:2") }],
      });
    },
  );

  test("replaces the reference of a moved match even if it already started and its run was not clean", () => {
    const moved = buildEvent({
      startsAt: at("15:15"),
      sources: refs("site-a:2"),
    });

    expect(
      reconcile([moved], [okRun("site-a", { discarded: 1 })], [stored()], {
        now: at("15:05"),
      }),
    ).toMatchObject({
      ...NOTHING,
      updated: [{ id: FIRST, sources: refs("site-a:2") }],
    });
  });

  test("joins two sources that never answer together", () => {
    const fromB = buildEvent({ id: "site-b:1", sources: refs("site-b:1") });

    expect(
      reconcile([fromB], [failedRun("site-a"), okRun("site-b")], [stored()]),
    ).toMatchObject({
      ...NOTHING,
      updated: [{ id: FIRST, sources: refs("site-a:1", "site-b:1") }],
    });
  });

  test.each([
    ["first", false],
    ["last", true],
  ])(
    "leaves the id to the exact reference when the similar match comes %s",
    (_, reversed) => {
      const similar = buildEvent({ sources: refs("site-a:2") });
      const exact = buildEvent({
        startsAt: at("15:20"),
        sources: refs("site-a:1"),
      });
      const events = [similar, exact];

      expect(
        reconcile(
          reversed ? events.reverse() : events,
          [okRun("site-a", { accepted: 2 })],
          [stored()],
        ),
      ).toMatchObject({
        ...NOTHING,
        inserted: [{ id: "new-1", sources: refs("site-a:2") }],
        updated: [{ id: FIRST, sources: refs("site-a:1") }],
      });
    },
  );

  test("gives each similar match the stored one that starts closest", () => {
    const known = [
      stored({ id: FIRST, startsAt: at("15:00"), sources: refs("site-a:1") }),
      stored({ id: SECOND, startsAt: at("15:20"), sources: refs("site-a:2") }),
    ];
    const events = [
      buildEvent({ startsAt: at("15:18"), sources: refs("site-b:2") }),
      buildEvent({ startsAt: at("15:01"), sources: refs("site-b:1") }),
    ];

    const { updated, inserted } = reconcile(
      events,
      [failedRun("site-a"), okRun("site-b")],
      known,
    );

    expect(inserted).toEqual([]);
    expect(updated.map(({ id, sources }) => [id, sources[1]])).toEqual([
      [SECOND, refs("site-b:2")[0]],
      [FIRST, refs("site-b:1")[0]],
    ]);
  });
});

describe("combining what is stored with what is new", () => {
  const known = stored({
    title: "Albany - Syracuse (A)",
    sources: refs("site-a:1", "site-b:1"),
  });
  const fromB = buildEvent({
    id: "site-b:1",
    title: "Syracuse at Albany (B)",
    startsAt: at("15:10"),
    sources: refs("site-b:1"),
  });

  test("keeps the title, time and order of the main source while it is down", () => {
    const runs = [failedRun("site-a"), okRun("site-b")];

    expect(reconcile([fromB], runs, [known])).toMatchObject(NOTHING);
  });

  test("fills what the main source never gave while it is down", () => {
    const { league, leagueCountry, ...bare } = known;
    expect(league).toBe("Friendly");
    expect(leagueCountry).toBeUndefined();
    const richer = { ...fromB, league: "Primera", leagueCountry: "CL" };

    expect(
      reconcile([richer], [failedRun("site-a"), okRun("site-b")], [bare]),
    ).toMatchObject({
      updated: [{ title: known.title, league: "Primera", leagueCountry: "CL" }],
    });
  });

  test("lets the new data win when the main source did not fail", () => {
    // It answered, but dropped an item that may be this one.
    const runs = [okRun("site-a", { discarded: 1 }), okRun("site-b")];

    expect(reconcile([fromB], runs, [known])).toMatchObject({
      ...NOTHING,
      updated: [
        {
          id: FIRST,
          title: fromB.title,
          startsAt: fromB.startsAt,
          sources: refs("site-b:1", "site-a:1"),
        },
      ],
    });
  });

  test("completes the new data with what was stored", () => {
    const bare = buildEvent({ title: "New title" });
    delete bare.teams;
    delete bare.league;
    const full = stored({ league: "Primera", leagueCountry: "CL" });

    expect(reconcile([bare], [okRun("site-a")], [full])).toMatchObject({
      updated: [
        {
          title: "New title",
          teams: ["Albany", "Syracuse"],
          league: "Primera",
          leagueCountry: "CL",
        },
      ],
    });
  });

  test("never puts a new league in the country of the stored one", () => {
    const event = buildEvent({ league: "Champions League" });
    const full = stored({ league: "Primera", leagueCountry: "CL" });

    const [updated] = reconcile([event], [okRun("site-a")], [full]).updated;

    expect(updated?.league).toBe("Champions League");
    expect(updated?.leagueCountry).toBeUndefined();
  });
});

describe("two stored events that are one, and one that was two", () => {
  test("merges the stored events of one answer into the oldest", () => {
    const known = [
      stored({ id: FIRST, sources: refs("site-a:1") }),
      stored({ id: SECOND, sources: refs("site-b:1", "site-c:1") }),
    ];
    const event = buildEvent({ sources: refs("site-a:1", "site-b:1") });
    const runs = [okRun("site-a"), okRun("site-b"), failedRun("site-c")];

    expect(reconcile([event], runs, known)).toMatchObject({
      ...NOTHING,
      updated: [
        { id: FIRST, sources: refs("site-a:1", "site-b:1", "site-c:1") },
      ],
      merged: [{ from: SECOND, into: FIRST }],
    });
  });

  test("leaves the id to the event with the main reference, even if it comes last", () => {
    const known = stored({ sources: refs("site-a:1", "site-b:1") });
    const events = [
      buildOtherEvent({ startsAt: at("14:50"), sources: refs("site-b:1") }),
      buildEvent({ sources: refs("site-a:1") }),
    ];

    expect(
      reconcile(events, [okRun("site-a"), okRun("site-b")], [known]),
    ).toMatchObject({
      ...NOTHING,
      inserted: [{ id: "new-1", sources: refs("site-b:1") }],
      updated: [{ id: FIRST, sources: refs("site-a:1") }],
    });
  });

  test("leaves the id to the first event when none has the main reference", () => {
    const known = stored({
      sources: refs("site-a:1", "site-b:1", "site-c:1"),
    });
    const events = [
      buildEvent({ sources: refs("site-c:1") }),
      buildOtherEvent({ sources: refs("site-b:1") }),
    ];
    const runs = [failedRun("site-a"), okRun("site-b"), okRun("site-c")];

    expect(reconcile(events, runs, [known])).toMatchObject({
      ...NOTHING,
      inserted: [{ id: "new-1", sources: refs("site-b:1") }],
      updated: [{ id: FIRST, sources: refs("site-a:1", "site-c:1") }],
    });
  });

  test("gives a reference that two events bring only to the first", () => {
    const events = [
      buildEvent({ sources: refs("site-a:1", "site-a:2") }),
      buildOtherEvent({ sources: refs("site-a:2", "site-a:9") }),
      buildOtherEvent({ sources: refs("site-a:2") }),
    ];

    const { inserted } = reconcile(events, [okRun("site-a")], []);

    expect(inserted.map(({ sources }) => sources)).toEqual([
      refs("site-a:1", "site-a:2"),
      refs("site-a:9"),
    ]);
  });
});

describe("withdrawing what a source no longer lists", () => {
  const other = buildOtherEvent();

  test("withdraws a future match after a clean answer without it", () => {
    expect(reconcile([other], [okRun("site-a")], [stored()])).toMatchObject({
      ...NOTHING,
      inserted: [{ title: other.title }],
      withdrawn: [FIRST],
      sourcesKept: [],
    });
  });

  test.each([
    ["failed", failedRun("site-a")],
    ["discarded", okRun("site-a", { discarded: 1 })],
    ["empty", okRun("site-a", { accepted: 0 })],
  ] as const)("keeps it when the run was %s, and says so", (reason, run) => {
    expect(reconcile([], [run], [stored()])).toEqual({
      ...NOTHING,
      sourcesKept: [{ sourceId: "site-a", reason }],
    });
  });

  test("keeps it when its source was not asked", () => {
    const fromB = buildOtherEvent({ sources: refs("site-b:9") });

    expect(reconcile([fromB], [okRun("site-b")], [stored()])).toMatchObject({
      updated: [],
      withdrawn: [],
    });
  });

  test.each([
    ["starts before the range", { range: { from: at("15:01"), to: DAY.to } }],
    [
      "starts when the range ends",
      { range: { from: DAY.from, to: at("15:00") } },
    ],
    ["has just started", { now: at("15:00") }],
  ])("keeps a match that %s", (_, context) => {
    expect(
      reconcile([other], [okRun("site-a")], [stored()], context),
    ).toMatchObject({ updated: [], withdrawn: [] });
  });

  test("withdraws only the reference when another source still lists the match", () => {
    const known = stored({ sources: refs("site-a:1", "site-b:1") });
    const fromB = buildEvent({ sources: refs("site-b:1") });

    expect(
      reconcile([other, fromB], [okRun("site-a"), okRun("site-b")], [known]),
    ).toMatchObject({
      updated: [{ id: FIRST, sources: refs("site-b:1") }],
      withdrawn: [],
    });
  });

  test("keeps the references of a match that no source lists but one may", () => {
    const known = stored({ sources: refs("site-a:1", "site-b:1") });

    expect(
      reconcile([other], [okRun("site-a"), failedRun("site-b")], [known]),
    ).toMatchObject({
      updated: [{ id: FIRST, title: known.title, sources: refs("site-b:1") }],
      withdrawn: [],
      sourcesKept: [{ sourceId: "site-b", reason: "failed" }],
    });
  });

  test.each([
    ["stored", at("15:00"), at("15:20")],
    ["new", at("15:20"), at("15:00")],
  ])(
    "keeps the reference when the match started by its %s time",
    (_, storedStart, newStart) => {
      const known = stored({
        startsAt: storedStart,
        sources: refs("site-a:1", "site-b:1"),
      });
      const moved = buildEvent({
        startsAt: newStart,
        sources: refs("site-b:1"),
      });

      expect(
        reconcile([other, moved], [okRun("site-a"), okRun("site-b")], [known], {
          now: at("15:10"),
        }),
      ).toMatchObject({
        updated: [
          { startsAt: newStart, sources: refs("site-b:1", "site-a:1") },
        ],
      });
    },
  );
});
