import { expect, test } from "vitest";
import { rankStreams } from "../../src/ranking/rankStreams.ts";
import { scoreStream } from "../../src/ranking/scoreStream.ts";
import { scoringPreferencesSchema } from "../../src/ranking/scoringPreferences.ts";
import type { Stream } from "../../src/domain/Stream.ts";
import { buildStream } from "../support/domainFixtures.ts";

const stream = (name: string, overrides: Partial<Stream> = {}) =>
  buildStream({ url: `https://stream.test/${name}`, ...overrides });
const namesOf = (streams: Stream[]) =>
  streams.map(({ url }) => url.replace("https://stream.test/", ""));

test("ranks the streams from the best to the worst", () => {
  const streams = [
    stream("spanish-480", { language: "es", quality: 480 }),
    stream("english-1080", { language: "en", quality: 1080 }),
    stream("spanish-unknown", { language: "es" }),
    stream("spanish-720", { language: "es", quality: 720 }),
    stream("spanish-1080", { language: "es", quality: 1080 }),
  ];

  expect(namesOf(rankStreams(streams))).toEqual([
    "spanish-1080",
    "english-1080",
    "spanish-720",
    "spanish-unknown",
    "spanish-480",
  ]);
});

test("a slow stream full of ads loses to a fast and clean one of lower quality", () => {
  const slow = stream("slow", {
    quality: 1080,
    latencyMs: 10_000,
    adCount: 10,
  });
  const fast = stream("fast", { quality: 720, latencyMs: 1000, adCount: 0 });

  expect(namesOf(rankStreams([slow, fast]))).toEqual(["fast", "slow"]);
});

test("follows the preferences", () => {
  const sharp = stream("english-1080", { language: "en", quality: 1080 });
  const local = stream("spanish-720", { language: "es", quality: 720 });
  const languageFirst = scoringPreferencesSchema.parse({
    weights: { language: 100 },
  });

  expect(namesOf(rankStreams([local, sharp]))).toEqual([
    "english-1080",
    "spanish-720",
  ]);
  expect(
    namesOf(rankStreams([sharp, local], { preferences: languageFirst })),
  ).toEqual(["spanish-720", "english-1080"]);
});

test("gives each stream the history of its own source", () => {
  const streams = [
    stream("failing", { sourceId: "site-a" }),
    stream("working", { sourceId: "site-b" }),
    stream("unknown", { sourceId: "site-c" }),
  ];
  const histories = new Map([
    ["site-a", { ok: 0, failed: 20 }],
    ["site-b", { ok: 20, failed: 0 }],
  ]);

  expect(namesOf(rankStreams(streams, { histories }))).toEqual([
    "working",
    "unknown",
    "failing",
  ]);
});

test("keeps the order of the streams that score the same", () => {
  const streams = ["a", "b", "c", "d"].map((name) => stream(name));

  expect(namesOf(rankStreams(streams))).toEqual(["a", "b", "c", "d"]);
  expect(namesOf(rankStreams([...streams].reverse()))).toEqual([
    "d",
    "c",
    "b",
    "a",
  ]);
});

test("sets the score of every stream, replacing one that came with it", () => {
  const input = stream("a", { quality: 720, score: 99 });

  const [ranked] = rankStreams([input]);

  expect(ranked?.score).toBe(scoreStream(input));
  expect(ranked?.score).not.toBe(99);
});

test("ranks an empty list", () => {
  expect(rankStreams([])).toEqual([]);
});

test("does not change the streams it receives", () => {
  const streams = [
    stream("low", { quality: 480, score: 7 }),
    stream("high", { quality: 1080 }),
  ];
  const before = structuredClone(streams);

  const ranked = rankStreams(streams);

  expect(streams).toEqual(before);
  expect(ranked).not.toBe(streams);
  expect(ranked[0]).not.toBe(streams[1]);
});
