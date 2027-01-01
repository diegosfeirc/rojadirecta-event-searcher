import { expect, test, vi } from "vitest";
import { SourceUnavailableError } from "../../src/errors.ts";
import type {
  PageFetcher,
  PageResponse,
} from "../../src/scraping/fetchWithFallback.ts";
import { ScheduleBuilder } from "../../src/scraping/ScheduleBuilder.ts";
import {
  ScheduleProvider,
  type ReadContext,
} from "../../src/scraping/ScheduleProvider.ts";
import { buildEvent } from "../support/domainFixtures.ts";

/** Its page is the start of its only match, or a link to another page. */
class ExampleProvider extends ScheduleProvider {
  readonly id = "example";
  protected readonly name = "Example";

  protected async readSchedule(
    response: PageResponse,
    { fetchNext }: ReadContext,
  ) {
    const text = new TextDecoder().decode(response.body);
    const start = text.startsWith("https:")
      ? new TextDecoder().decode((await fetchNext(text)).body)
      : text;
    const builder = new ScheduleBuilder({
      sourceId: this.id,
      baseUrl: response.url,
    });
    builder.add({
      title: "A - B",
      sport: "football",
      startsAt: new Date(start),
      links: [{ url: "/live" }],
    });
    return builder.build();
  }
}

const START = "2026-12-31T20:00:00Z";
const RANGE = {
  from: new Date("2026-12-31T00:00:00Z"),
  to: new Date("2027-01-01T00:00:00Z"),
};

/** A site whose only page says what `body` holds at that moment. */
const createSite = () => {
  const clock = { now: new Date("2026-12-31T12:00:00Z") };
  const site = { body: START };
  const fetcher = vi.fn<PageFetcher>((url) =>
    Promise.resolve({ url, body: new TextEncoder().encode(site.body) }),
  );
  const provider = new ExampleProvider({
    urls: ["https://example.test/"],
    fetcher,
    now: () => clock.now,
  });
  const listOne = async () => {
    const [event] = await provider.listEvents(RANGE);
    if (!event) throw new Error("There is no event.");
    return event;
  };
  return { clock, site, fetcher, provider, listOne };
};

test("lists only the events that start in the range, without its end", async () => {
  const { provider } = createSite();
  const start = new Date(START);
  const later = new Date("2026-12-31T21:00:00Z");

  expect(await provider.listEvents({ from: start, to: later })).toHaveLength(1);
  expect(await provider.listEvents({ from: later, to: RANGE.to })).toEqual([]);
  expect(await provider.listEvents({ from: RANGE.from, to: start })).toEqual(
    [],
  );
});

test("gives the streams of an event without reading the site again", async () => {
  const { provider, fetcher, listOne } = createSite();

  const event = await listOne();

  expect(await provider.getStreams(event)).toStrictEqual([
    { url: "https://example.test/live", sourceId: "example", type: "iframe" },
  ]);
  expect(fetcher).toHaveBeenCalledOnce();
});

test("reads the site again for streams when a minute has passed", async () => {
  const { provider, fetcher, clock, listOne } = createSite();
  const event = await listOne();

  clock.now = new Date(clock.now.getTime() + 59_999);
  await provider.getStreams(event);
  expect(fetcher).toHaveBeenCalledTimes(1);
  clock.now = new Date(clock.now.getTime() + 1);
  await provider.getStreams(event);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("always reads the site for the list", async () => {
  const { fetcher, site, listOne } = createSite();
  await listOne();
  site.body = "2026-12-31T20:15:00Z";

  expect((await listOne()).startsAt).toEqual(new Date(site.body));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("finds the streams after the site corrects the start", async () => {
  const { provider, site, clock, listOne } = createSite();
  const event = await listOne();
  site.body = "2026-12-31T20:15:00Z";
  clock.now = new Date(clock.now.getTime() + 60_000);

  expect(await provider.getStreams(event)).toHaveLength(1);
});

test("a slow answer does not replace a newer one", async () => {
  const { provider, site, clock, fetcher, listOne } = createSite();
  const slow = Promise.withResolvers<PageResponse>();
  const url = "https://example.test/";
  const oldBody = new TextEncoder().encode("2026-12-30T20:00:00Z");
  fetcher.mockReturnValueOnce(slow.promise);

  const oldList = provider.listEvents(RANGE);
  clock.now = new Date(clock.now.getTime() + 1_000);
  site.body = START;
  const event = await listOne();
  slow.resolve({ url, body: oldBody });
  await oldList;

  expect(await provider.getStreams(event)).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("does not remember a failure", async () => {
  const { provider, site, listOne } = createSite();
  const event = await listOne();
  const other = createSite();
  other.site.body = "broken";

  await expect(other.provider.getStreams(event)).rejects.toThrow(
    SourceUnavailableError,
  );
  other.site.body = site.body;
  expect(await other.provider.getStreams(event)).toHaveLength(1);
  expect(await provider.getStreams(event)).toHaveLength(1);
});

test("fails when the rows stop making sense, instead of giving no events", async () => {
  const { provider, site } = createSite();
  site.body = "a new layout";

  await expect(provider.listEvents(RANGE)).rejects.toThrow(
    "Example is unavailable at https://example.test/",
  );
});

test("the limit of a URL covers the pages it leads to", async () => {
  vi.useFakeTimers();
  try {
    const provider = new ExampleProvider({
      urls: ["https://first.test/", "https://second.test/"],
      urlTimeoutMs: 1_000,
      fetcher: (url) =>
        url === "https://hangs.test/"
          ? new Promise(() => undefined)
          : Promise.resolve({
              url,
              body: new TextEncoder().encode(
                url === "https://first.test/" ? "https://hangs.test/" : START,
              ),
            }),
    });

    const events = provider.listEvents(RANGE);
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(events).resolves.toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

test("rejects when every URL fails", async () => {
  const provider = new ExampleProvider({
    urls: ["https://a.test/", "https://b.test/"],
    fetcher: () => Promise.reject(new Error("HTTP 502")),
  });

  await expect(provider.listEvents(RANGE)).rejects.toThrow(
    "https://a.test/: HTTP 502; https://b.test/: HTTP 502",
  );
});

test("asks nothing for an event of another source", async () => {
  const { provider, fetcher } = createSite();

  expect(await provider.getStreams(buildEvent())).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

test("rejects with the reason of a signal that already aborted", async () => {
  const { provider, fetcher, listOne } = createSite();
  const event = await listOne();
  fetcher.mockClear();
  const reason = new Error("cancelled");
  const options = { signal: AbortSignal.abort(reason) };

  await expect(provider.listEvents(RANGE, options)).rejects.toBe(reason);
  await expect(provider.getStreams(event, options)).rejects.toBe(reason);
  await expect(provider.getStreams(buildEvent(), options)).rejects.toBe(reason);
  expect(fetcher).not.toHaveBeenCalled();
});
