import { getEventListeners } from "node:events";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  SourceAggregator,
  type SourceRun,
} from "../../src/aggregator/SourceAggregator.ts";
import type { SportsEvent } from "../../src/domain/SportsEvent.ts";
import type { Stream } from "../../src/domain/Stream.ts";
import { ScraperError, SourceTimeoutError } from "../../src/errors.ts";
import { buildEvent, buildStream } from "../support/domainFixtures.ts";
import { FakeProvider } from "../support/FakeProvider.ts";

const RANGE = {
  from: new Date("2026-12-12T00:00:00Z"),
  to: new Date("2026-12-13T00:00:00Z"),
};

afterEach(() => {
  vi.useRealTimers();
});

/** An event that only this source lists; the same match for every source. */
const eventOf = (sourceId: string, overrides: Partial<SportsEvent> = {}) =>
  buildEvent({
    id: `${sourceId}:1`,
    sources: [{ sourceId, externalId: "1" }],
    ...overrides,
  });

const buildProviders = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => new FakeProvider(`site-${index}`),
  );

const toSources = (providers: FakeProvider[], timeoutMs?: number) =>
  providers.map((provider) => ({ provider, timeoutMs }));

/** Leaves the query of the provider open until the test ends it. */
const holdEvents = (provider: FakeProvider) => {
  const gate = Promise.withResolvers<SportsEvent[]>();
  provider.listEvents.mockReturnValue(gate.promise);
  return gate;
};

/** Leaves the query of the provider open until its signal aborts. */
const hangUntilAborted = (provider: FakeProvider) =>
  provider.listEvents.mockImplementation(
    (_range, { signal } = {}) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () =>
          reject(new Error("page closed")),
        );
      }),
  );

const startedOf = (providers: FakeProvider[]) =>
  providers
    .filter(({ listEvents }) => listEvents.mock.calls.length > 0)
    .map(({ id }) => id);

/** Lets every promise that can move without a timer do it. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const errorOf = (run: SourceRun | undefined) => {
  if (run?.status !== "failed") throw new Error("The run did not fail.");
  return run.error;
};

describe("concurrency", () => {
  test("starts 4 of 6 sources, and the fifth when one ends", async () => {
    const providers = buildProviders(6);
    const gates = providers.map(holdEvents);
    const listing = new SourceAggregator(toSources(providers)).listEvents(
      RANGE,
    );

    await settle();
    expect(startedOf(providers)).toEqual([
      "site-0",
      "site-1",
      "site-2",
      "site-3",
    ]);

    gates[2]?.resolve([]);
    await settle();
    expect(startedOf(providers)).toHaveLength(5);

    gates.forEach((gate) => gate.resolve([]));
    const { runs } = await listing;
    expect(runs.map(({ sourceId }) => sourceId)).toEqual(
      providers.map(({ id }) => id),
    );
  });

  test("shares the limit among all calls of both methods", async () => {
    const provider = new FakeProvider("site-a");
    const gate = holdEvents(provider);
    const aggregator = new SourceAggregator([{ provider }], { concurrency: 2 });

    const calls = [
      aggregator.listEvents(RANGE),
      aggregator.listEvents(RANGE),
      aggregator.getStreams(eventOf("site-a")),
    ];
    await settle();
    expect(provider.listEvents).toHaveBeenCalledTimes(2);
    expect(provider.getStreams).not.toHaveBeenCalled();

    gate.resolve([]);
    await Promise.all(calls);
    expect(provider.getStreams).toHaveBeenCalledTimes(1);
  });
});

describe("slow sources", () => {
  test("ends a slow source and still gives the others", async () => {
    vi.useFakeTimers();
    const slow = new FakeProvider("slow");
    hangUntilAborted(slow);
    const healthy = new FakeProvider("healthy");
    healthy.listEvents.mockResolvedValue([eventOf("healthy")]);
    const listing = new SourceAggregator(
      toSources([slow, healthy], 1_000),
    ).listEvents(RANGE);

    await vi.advanceTimersByTimeAsync(1_000);
    const { events, runs } = await listing;

    expect(events).toEqual([eventOf("healthy")]);
    expect(runs).toEqual([
      {
        sourceId: "slow",
        status: "failed",
        durationMs: 1_000,
        error: new SourceTimeoutError("slow", 1_000),
      },
      {
        sourceId: "healthy",
        status: "ok",
        durationMs: 0,
        accepted: 1,
        discarded: 0,
      },
    ]);
    expect(slow.listEvents.mock.calls[0]?.[1]?.signal?.reason).toBe(
      errorOf(runs[0]),
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  test("gives the turn of a source that ignores its signal to the next one", async () => {
    vi.useFakeTimers();
    const deaf = new FakeProvider("deaf");
    const gate = holdEvents(deaf);
    const healthy = new FakeProvider("healthy");
    healthy.listEvents.mockResolvedValue([eventOf("healthy")]);
    const listing = new SourceAggregator(toSources([deaf, healthy], 1_000), {
      concurrency: 1,
    }).listEvents(RANGE);

    await vi.advanceTimersByTimeAsync(1_000);
    const { events, runs } = await listing;
    // Vitest fails the run if this late rejection is left unhandled.
    gate.reject(new Error("too late"));

    expect(events).toEqual([eventOf("healthy")]);
    expect(errorOf(runs[0])).toBeInstanceOf(SourceTimeoutError);
    expect(runs[1]).toMatchObject({ status: "ok" });
  });

  test("does not count the wait for a turn as time of the source", async () => {
    vi.useFakeTimers();
    const [first, second] = [
      new FakeProvider("first"),
      new FakeProvider("second"),
    ];
    const gates = [holdEvents(first), holdEvents(second)];
    const listing = new SourceAggregator(toSources([first, second], 1_000), {
      concurrency: 1,
    }).listEvents(RANGE);

    await vi.advanceTimersByTimeAsync(900);
    gates[0]?.resolve([]);
    await vi.advanceTimersByTimeAsync(900);
    gates[1]?.resolve([]);

    expect((await listing).runs).toMatchObject([
      { status: "ok", durationMs: 900 },
      { status: "ok", durationMs: 900 },
    ]);
  });

  test("gives each source its own limit, 30 seconds by default", async () => {
    vi.useFakeTimers();
    const providers = buildProviders(3);
    providers.forEach(hangUntilAborted);
    const listing = new SourceAggregator(
      providers.map((provider, index) => ({
        provider,
        timeoutMs: [1_000, 5_000][index],
      })),
    ).listEvents(RANGE);

    await vi.advanceTimersByTimeAsync(30_000);

    expect((await listing).runs.map(({ durationMs }) => durationMs)).toEqual([
      1_000, 5_000, 30_000,
    ]);
  });
});

describe("sources that fail", () => {
  test("reports the original error and still gives the others", async () => {
    const [rejects, throws, healthy] = [
      new FakeProvider("rejects"),
      new FakeProvider("throws"),
      new FakeProvider("healthy"),
    ];
    const siteDown = new Error("site down");
    const bug = new TypeError("not a function");
    rejects.listEvents.mockRejectedValue(siteDown);
    throws.listEvents.mockImplementation(() => {
      throw bug;
    });
    healthy.listEvents.mockResolvedValue([eventOf("healthy")]);

    const { events, runs } = await new SourceAggregator(
      toSources([rejects, throws, healthy]),
    ).listEvents(RANGE);

    expect(events).toEqual([eventOf("healthy")]);
    expect(errorOf(runs[0])).toBe(siteDown);
    expect(errorOf(runs[1])).toBe(bug);
    expect(runs[2]).toMatchObject({ sourceId: "healthy", status: "ok" });
  });

  test("wraps a failure that is not an Error", async () => {
    const provider = new FakeProvider("site-a");
    provider.listEvents.mockRejectedValue("site down");

    const { runs } = await new SourceAggregator([{ provider }]).listEvents(
      RANGE,
    );

    expect(errorOf(runs[0])).toBeInstanceOf(Error);
    expect(errorOf(runs[0]).cause).toBe("site down");
  });

  test("gives an empty list and every failure when all of them fail", async () => {
    const providers = buildProviders(3);
    providers.forEach(({ listEvents }) =>
      listEvents.mockRejectedValue(new Error("site down")),
    );

    const { events, runs } = await new SourceAggregator(
      toSources(providers),
    ).listEvents(RANGE);

    expect(events).toEqual([]);
    expect(runs.map(({ status }) => status)).toEqual([
      "failed",
      "failed",
      "failed",
    ]);
  });
});

describe("sources that repeat an event", () => {
  test.for([
    ["in order", [0, 1]],
    ["in reverse order", [1, 0]],
  ] as const)(
    "merges it by priority when they answer %s",
    async ([, order]) => {
      const providers = [
        new FakeProvider("site-a"),
        new FakeProvider("site-b"),
      ];
      const answers = [
        eventOf("site-a", { league: undefined }),
        eventOf("site-b", { title: "Syracuse at Albany", league: "Cup" }),
      ];
      const gates = providers.map(holdEvents);
      const listing = new SourceAggregator(toSources(providers)).listEvents(
        RANGE,
      );

      for (const index of order) {
        gates[index]?.resolve(answers.slice(index, index + 1));
        await settle();
      }

      const { events, runs } = await listing;
      expect(events).toEqual([
        {
          ...eventOf("site-a"),
          league: "Cup",
          sources: [
            { sourceId: "site-a", externalId: "1" },
            { sourceId: "site-b", externalId: "1" },
          ],
        },
      ]);
      expect(runs).toMatchObject([
        { sourceId: "site-a", accepted: 1 },
        { sourceId: "site-b", accepted: 1 },
      ]);
    },
  );

  test("uses the rule it is given", async () => {
    const providers = [new FakeProvider("site-a"), new FakeProvider("site-b")];
    providers.forEach(({ id, listEvents }) =>
      listEvents.mockResolvedValue([eventOf(id)]),
    );

    const { events } = await new SourceAggregator(toSources(providers), {
      isSameEvent: () => false,
    }).listEvents(RANGE);

    expect(events).toHaveLength(2);
  });
});

test("gives each league one name and country, and leaves the unknown ones", async () => {
  const providers = buildProviders(2);
  providers[0]?.listEvents.mockResolvedValue([
    eventOf("site-0", { league: "Spanish Primera Division" }),
  ]);
  providers[1]?.listEvents.mockResolvedValue([
    eventOf("site-1", { league: "Spain Primera Division", title: "Other" }),
    eventOf("site-1", {
      league: "Backyard Cup",
      teams: ["Boston", "Utica"],
      sources: [{ sourceId: "site-1", externalId: "2" }],
    }),
    eventOf("site-1", {
      league: undefined,
      teams: ["Bronx", "Queens"],
      sources: [{ sourceId: "site-1", externalId: "3" }],
    }),
  ]);

  const { events } = await new SourceAggregator(
    toSources(providers),
  ).listEvents(RANGE);

  expect(
    events.map(({ league, leagueCountry }) => [league, leagueCountry]),
  ).toEqual([
    ["LaLiga", "ES"],
    ["Backyard Cup", undefined],
    [undefined, undefined],
  ]);
});

test("reads the country that a source gives with its league", async () => {
  const providers = buildProviders(1);
  providers[0]?.listEvents.mockResolvedValue([
    eventOf("site-0", { league: "BUNDESLIGA", leagueCountry: "DE" }),
  ]);

  const { events } = await new SourceAggregator(
    toSources(providers),
  ).listEvents(RANGE);

  expect(events).toMatchObject([{ league: "Bundesliga", leagueCountry: "DE" }]);
});

describe("validation", () => {
  const listFrom = async (answer: unknown) => {
    const provider = new FakeProvider("site-a");
    provider.listEvents.mockResolvedValue(answer as SportsEvent[]);
    const { events, runs } = await new SourceAggregator([
      { provider },
    ]).listEvents(RANGE);
    return { events, run: runs[0] };
  };

  test("drops and counts what is invalid or names another source", async () => {
    const valid = eventOf("site-a");
    const { events, run } = await listFrom([
      { ...valid, title: "" },
      { ...valid, title: "Albany\0" },
      eventOf("site-a", {
        sources: [{ sourceId: "site-a", externalId: "x".repeat(601) }],
      }),
      valid,
      null,
      eventOf("site-b"),
      eventOf("site-a", {
        sources: [
          { sourceId: "site-a", externalId: "1" },
          { sourceId: "site-b", externalId: "1" },
        ],
      }),
    ]);

    expect(events).toEqual([valid]);
    expect(run).toMatchObject({ status: "ok", accepted: 1, discarded: 6 });
  });

  test("gives the parsed values, without unknown fields", async () => {
    const { events } = await listFrom([
      { ...eventOf("site-a"), title: "  Albany - Syracuse ", html: "<b>" },
    ]);

    expect(events).toStrictEqual([eventOf("site-a")]);
  });

  test("fails the source when nothing it gave is valid", async () => {
    const { events, run } = await listFrom([{ title: "Albany" }, null]);

    expect(events).toEqual([]);
    expect(errorOf(run)).toBeInstanceOf(ScraperError);
    expect(errorOf(run).message).toContain("2 items");
    expect(errorOf(run).cause).toBeInstanceOf(Error);
  });

  test("accepts that a source has nothing", async () => {
    expect(await listFrom([])).toMatchObject({
      events: [],
      run: { status: "ok", accepted: 0, discarded: 0 },
    });
  });

  test.for([undefined, null, {}, "[]"])(
    "fails the source when it answers %j instead of a list",
    async (answer) => {
      const { run } = await listFrom(answer);

      expect(errorOf(run)).toBeInstanceOf(ScraperError);
    },
  );
});

describe("the caller's signal", () => {
  const reason = new Error("shutdown");

  test("asks nobody when it was already aborted", async () => {
    const provider = new FakeProvider("site-a");
    const aggregator = new SourceAggregator([{ provider }]);
    const signal = AbortSignal.abort(reason);

    await expect(aggregator.listEvents(RANGE, { signal })).rejects.toBe(reason);
    await expect(
      aggregator.getStreams(eventOf("site-a"), { signal }),
    ).rejects.toBe(reason);
    await settle();
    expect(provider.listEvents).not.toHaveBeenCalled();
    expect(provider.getStreams).not.toHaveBeenCalled();
  });

  test("rejects even without sources to ask", async () => {
    await expect(
      new SourceAggregator([]).listEvents(RANGE, {
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason);
  });

  test("stops the running sources and never starts the queued ones", async () => {
    const controller = new AbortController();
    const providers = buildProviders(3);
    providers.forEach(hangUntilAborted);
    const listing = new SourceAggregator(toSources(providers), {
      concurrency: 1,
    }).listEvents(RANGE, { signal: controller.signal });
    await settle();

    controller.abort(reason);

    await expect(listing).rejects.toBe(reason);
    await settle();
    expect(startedOf(providers)).toEqual(["site-0"]);
    expect(providers[0]?.listEvents.mock.calls[0]?.[1]?.signal?.reason).toBe(
      reason,
    );
  });

  test("rejects at once when every query is waiting behind another call", async () => {
    const controller = new AbortController();
    const busy = new FakeProvider("busy");
    const queued = new FakeProvider("queued");
    const gate = holdEvents(busy);
    const aggregator = new SourceAggregator(toSources([busy, queued]), {
      concurrency: 1,
    });
    const otherCall = aggregator.listEvents(RANGE);
    const listing = aggregator.getStreams(eventOf("queued"), {
      signal: controller.signal,
    });
    await settle();

    controller.abort(reason);
    // The gate is still closed, so nothing has freed the turn.
    await expect(listing).rejects.toBe(reason);

    gate.resolve([]);
    const { runs } = await otherCall;
    expect(runs.map(({ status }) => status)).toEqual(["ok", "ok"]);
    await settle();
    expect(queued.getStreams).not.toHaveBeenCalled();
  });

  test("keeps no listener after the call", async () => {
    const { signal } = new AbortController();
    const [healthy, failing] = [
      new FakeProvider("healthy"),
      new FakeProvider("failing"),
    ];
    const gate = holdEvents(healthy);
    failing.listEvents.mockRejectedValue(new Error("site down"));
    const listing = new SourceAggregator(
      toSources([healthy, failing]),
    ).listEvents(RANGE, { signal });
    await settle();
    expect(getEventListeners(signal, "abort")).not.toHaveLength(0);

    gate.resolve([]);
    await listing;

    expect(getEventListeners(signal, "abort")).toHaveLength(0);
  });
});

describe("the sources", () => {
  test("must have different ids", () => {
    expect(
      () =>
        new SourceAggregator(
          toSources([new FakeProvider("site-a"), new FakeProvider("site-a")]),
        ),
    ).toThrow('"site-a"');
  });

  test("may be none", async () => {
    const aggregator = new SourceAggregator([]);

    await expect(aggregator.listEvents(RANGE)).resolves.toEqual({
      events: [],
      runs: [],
    });
    await expect(aggregator.getStreams(buildEvent())).resolves.toEqual({
      streams: [],
      runs: [],
    });
  });

  test("receive the range", async () => {
    const provider = new FakeProvider("site-a");

    await new SourceAggregator([{ provider }]).listEvents(RANGE);

    expect(provider.listEvents).toHaveBeenCalledWith(RANGE, {
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });
});

describe("getStreams", () => {
  const event = eventOf("site-a", {
    sources: [
      { sourceId: "disabled", externalId: "1" },
      { sourceId: "site-b", externalId: "1" },
      { sourceId: "site-a", externalId: "1" },
    ],
  });
  const buildSources = (
    answers: Record<string, Stream[]>,
  ): Record<string, FakeProvider> =>
    Object.fromEntries(
      Object.entries(answers).map(([id, streams]) => {
        const provider = new FakeProvider(id);
        provider.getStreams.mockResolvedValue(streams);
        return [id, provider];
      }),
    );

  test("asks only the sources of the event that are still enabled", async () => {
    const providers = buildSources({
      "site-a": [],
      "site-b": [],
      "site-c": [],
    });

    const { runs } = await new SourceAggregator(
      toSources(Object.values(providers)),
    ).getStreams(event);

    expect(runs.map(({ sourceId }) => sourceId)).toEqual(["site-a", "site-b"]);
    expect(providers["site-a"]?.getStreams).toHaveBeenCalledWith(event, {
      signal: expect.any(AbortSignal) as AbortSignal,
    });
    expect(providers["site-c"]?.getStreams).not.toHaveBeenCalled();
  });

  test("keeps a repeated URL once, from the source with the highest priority", async () => {
    const shared = "https://stream.test/live";
    const providers = buildSources({
      "site-a": [buildStream({ url: shared, quality: 720 })],
      "site-b": [
        // The same URL once it is normalized.
        buildStream({
          url: "HTTPS://STREAM.test:443/live",
          sourceId: "site-b",
        }),
        buildStream({ url: "https://stream.test/other", sourceId: "site-b" }),
      ],
    });

    const { streams, runs } = await new SourceAggregator(
      toSources(Object.values(providers)),
    ).getStreams(event);

    expect(streams).toEqual([
      buildStream({ url: shared, quality: 720 }),
      buildStream({ url: "https://stream.test/other", sourceId: "site-b" }),
    ]);
    expect(runs).toMatchObject([{ accepted: 1 }, { accepted: 2 }]);
  });

  test("drops the streams that are invalid or name another source", async () => {
    const providers = buildSources({
      "site-a": [
        buildStream(),
        buildStream({ url: "javascript:alert(1)" }),
        buildStream({ url: "https://stream.test/b", sourceId: "site-b" }),
      ],
    });

    const { streams, runs } = await new SourceAggregator(
      toSources(Object.values(providers)),
    ).getStreams(event);

    expect(streams).toEqual([buildStream()]);
    expect(runs).toMatchObject([{ status: "ok", accepted: 1, discarded: 2 }]);
  });

  test("reports a source that fails and still gives the others", async () => {
    const providers = buildSources({
      "site-a": [],
      "site-b": [buildStream({ sourceId: "site-b" })],
    });
    const siteDown = new Error("site down");
    providers["site-a"]?.getStreams.mockRejectedValue(siteDown);

    const { streams, runs } = await new SourceAggregator(
      toSources(Object.values(providers)),
    ).getStreams(event);

    expect(streams).toHaveLength(1);
    expect(errorOf(runs[0])).toBe(siteDown);
    expect(runs[1]).toMatchObject({ status: "ok" });
  });
});
