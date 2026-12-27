import { expect, test } from "vitest";
import type { SportsEvent } from "../../src/domain/SportsEvent.ts";
import { buildEvent } from "../support/domainFixtures.ts";
import { FakeProvider } from "../support/FakeProvider.ts";

const RANGE = {
  from: new Date("2026-12-12T00:00:00Z"),
  to: new Date("2026-12-13T00:00:00Z"),
};

test("finds nothing until the test says otherwise", async () => {
  const provider = new FakeProvider();

  await expect(provider.listEvents(RANGE)).resolves.toEqual([]);
  await expect(provider.getStreams(buildEvent())).resolves.toEqual([]);
});

test("answers when the test decides", async () => {
  const provider = new FakeProvider();
  const event = buildEvent();
  const answer = Promise.withResolvers<SportsEvent[]>();
  provider.listEvents.mockReturnValueOnce(answer.promise);
  let events: unknown;

  const listing = provider.listEvents(RANGE).then((found) => {
    events = found;
  });
  await Promise.resolve();
  expect(events).toBeUndefined();

  answer.resolve([event]);
  await listing;
  expect(events).toEqual([event]);
  expect(provider.listEvents).toHaveBeenCalledWith(RANGE);
});

test("rejects when the source cannot be read", async () => {
  const provider = new FakeProvider();
  provider.getStreams.mockRejectedValueOnce(new Error("site down"));

  await expect(provider.getStreams(buildEvent())).rejects.toThrow("site down");
});

test("stops with the reason of the signal", async () => {
  const provider = new FakeProvider();
  provider.listEvents.mockImplementationOnce(
    (_range, { signal } = {}) =>
      new Promise((_resolve, reject) => {
        // An abort that already happened would never reach the listener.
        signal?.throwIfAborted();
        signal?.addEventListener("abort", () => reject(signal.reason as Error));
      }),
  );
  const controller = new AbortController();
  const reason = new Error("user left");

  const listing = provider.listEvents(RANGE, { signal: controller.signal });
  controller.abort(reason);

  await expect(listing).rejects.toBe(reason);
});
