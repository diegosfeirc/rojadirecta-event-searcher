import { describe, expect, test } from "vitest";
import { scoreStream } from "../../src/ranking/scoreStream.ts";
import { scoringPreferencesSchema } from "../../src/ranking/scoringPreferences.ts";
import { buildStream } from "../support/domainFixtures.ts";

const preferences = (input: object) => scoringPreferencesSchema.parse(input);
/** Only this criterion counts, so the test sees nothing else. */
const only = (criterion: string, extra: object = {}) =>
  preferences({
    weights: {
      quality: 0,
      language: 0,
      latency: 0,
      ads: 0,
      stability: 0,
      [criterion]: 1,
    },
    ...extra,
  });

describe("quality", () => {
  const score = (quality?: number) =>
    scoreStream(buildStream({ quality }), { preferences: only("quality") });

  test("grows with the height of the video", () => {
    expect(score(1080)).toBeGreaterThan(score(720));
    expect(score(720)).toBeGreaterThan(score(480));
  });

  test("an unknown quality beats a bad one and loses to a good one", () => {
    expect(score(720)).toBeGreaterThan(score(undefined));
    expect(score(undefined)).toBeGreaterThan(score(240));
  });

  test("gives nothing more for going over 1080p", () => {
    expect(score(2160)).toBe(score(1080));
  });
});

describe("language", () => {
  const score = (language?: string, preferredLanguages = ["es", "en", "fr"]) =>
    scoreStream(buildStream({ language }), {
      preferences: only("language", { preferredLanguages }),
    });

  test("follows the order of the preferred languages", () => {
    expect(score("es")).toBeGreaterThan(score("en"));
    expect(score("en")).toBeGreaterThan(score("fr"));
  });

  test("an unknown language loses to every preferred one", () => {
    expect(score("fr")).toBeGreaterThan(score(undefined));
    expect(score("fr", ["fr"])).toBeGreaterThan(score(undefined, ["fr"]));
  });

  test("an unknown language beats one that is not preferred", () => {
    expect(score(undefined)).toBeGreaterThan(score("pt"));
  });

  test("gives nothing to a language that is not preferred", () => {
    expect(score("pt")).toBe(0);
  });

  test("an empty list prefers no language", () => {
    expect(score("es", [])).toBe(score("pt", []));
    expect(score(undefined, [])).toBe(score("pt", []));
    expect(score("pt", [])).toBeGreaterThan(0);
  });
});

describe("latency", () => {
  const score = (latencyMs?: number) =>
    scoreStream(buildStream({ latencyMs }), { preferences: only("latency") });

  test("falls as the stream takes longer", () => {
    expect(score(500)).toBeGreaterThan(score(3000));
    expect(score(3000)).toBeGreaterThan(score(10_000));
  });

  test("an unknown latency beats a bad one and loses to a good one", () => {
    expect(score(500)).toBeGreaterThan(score(undefined));
    expect(score(undefined)).toBeGreaterThan(score(10_000));
  });

  test("is at its best with no wait", () => {
    expect(score(0)).toBe(1);
  });
});

describe("ads", () => {
  const score = (adCount?: number) =>
    scoreStream(buildStream({ adCount }), { preferences: only("ads") });

  test("falls as the stream shows more ads", () => {
    expect(score(1)).toBeGreaterThan(score(3));
    expect(score(3)).toBeGreaterThan(score(10));
  });

  test("an unknown count beats a bad one and loses to a clean stream", () => {
    expect(score(0)).toBeGreaterThan(score(undefined));
    expect(score(undefined)).toBeGreaterThan(score(10));
  });

  test("is at its best with no ads", () => {
    expect(score(0)).toBe(1);
  });
});

describe("stability", () => {
  const score = (history?: { ok: number; failed: number }) =>
    scoreStream(buildStream(), { preferences: only("stability"), history });

  test("rises with the share of runs that worked", () => {
    expect(score({ ok: 9, failed: 1 })).toBeGreaterThan(
      score({ ok: 5, failed: 5 }),
    );
    expect(score({ ok: 5, failed: 5 })).toBeGreaterThan(
      score({ ok: 1, failed: 9 }),
    );
  });

  test("a source without history beats a failing one and loses to a working one", () => {
    expect(score({ ok: 9, failed: 1 })).toBeGreaterThan(score(undefined));
    expect(score(undefined)).toBeGreaterThan(score({ ok: 1, failed: 9 }));
  });

  test("one success of one does not beat 95 of 100", () => {
    expect(score({ ok: 95, failed: 5 })).toBeGreaterThan(
      score({ ok: 1, failed: 0 }),
    );
  });
});

describe("weights", () => {
  const stream = buildStream({
    quality: 720,
    language: "en",
    latencyMs: 2000,
    adCount: 4,
  });
  const history = { ok: 8, failed: 2 };

  test("a weight of zero turns its criterion off", () => {
    const withoutAds = preferences({ weights: { ads: 0 } });

    expect(
      scoreStream({ ...stream, adCount: 0 }, { preferences: withoutAds }),
    ).toBe(
      scoreStream({ ...stream, adCount: 50 }, { preferences: withoutAds }),
    );
  });

  test("the scale of the weights does not matter", () => {
    const base = scoreStream(stream, { history });
    const tenTimes = preferences({
      weights: {
        quality: 450,
        language: 150,
        latency: 150,
        ads: 150,
        stability: 100,
      },
    });

    expect(scoreStream(stream, { preferences: tenTimes, history })).toBeCloseTo(
      base,
      10,
    );
  });

  test("stays between 0 and 1", () => {
    const best = buildStream({
      quality: 1080,
      language: "es",
      latencyMs: 0,
      adCount: 0,
    });
    const worst = buildStream({
      quality: 1,
      language: "pt",
      latencyMs: 1e9,
      adCount: 1e6,
    });

    expect(
      scoreStream(best, { history: { ok: 1_000_000, failed: 0 } }),
    ).toBeLessThanOrEqual(1);
    expect(
      scoreStream(worst, { history: { ok: 0, failed: 1_000_000 } }),
    ).toBeGreaterThanOrEqual(0);
  });

  test("uses the default weights when none are given", () => {
    expect(scoreStream(stream, { history })).toBe(
      scoreStream(stream, { preferences: preferences({}), history }),
    );
    expect(scoreStream(stream)).toBe(scoreStream(stream, {}));
  });

  test("the heavier criterion decides between two streams", () => {
    const sharp = buildStream({ quality: 1080, language: "pt" });
    const local = buildStream({ quality: 480, language: "es" });
    const qualityFirst = preferences({});
    const languageFirst = preferences({ weights: { language: 100 } });

    expect(scoreStream(sharp, { preferences: qualityFirst })).toBeGreaterThan(
      scoreStream(local, { preferences: qualityFirst }),
    );
    expect(scoreStream(local, { preferences: languageFirst })).toBeGreaterThan(
      scoreStream(sharp, { preferences: languageFirst }),
    );
  });
});
