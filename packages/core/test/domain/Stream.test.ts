import { expect, test } from "vitest";
import { streamSchema } from "../../src/domain/Stream.ts";
import { buildStream } from "../support/domainFixtures.ts";

test("accepts a stream with only the required fields", () => {
  const stream = buildStream();

  expect(streamSchema.parse(stream)).toEqual(stream);
});

test("accepts every optional field and an address with an IP and a port", () => {
  const stream = buildStream({
    url: "http://192.168.1.10:8080/live",
    type: "iframe",
    language: "es",
    quality: 1080,
    latencyMs: 1200,
    adCount: 2,
    score: 0.5,
  });

  expect(streamSchema.parse(stream)).toEqual(stream);
});

test("accepts a latency of zero and a stream without ads", () => {
  const stream = buildStream({ latencyMs: 0, adCount: 0 });

  expect(streamSchema.parse(stream)).toEqual(stream);
});

test.each([
  ["a javascript: link", { url: "javascript:alert(1)" }],
  ["an acestream: link", { url: "acestream://0123456789abcdef" }],
  ["a link that is not a URL", { url: "stream.test/live" }],
  ["an uppercase language", { language: "EN" }],
  ["a three-letter language", { language: "spa" }],
  ["a quality of zero", { quality: 0 }],
  ["a negative quality", { quality: -720 }],
  ["a fractional quality", { quality: 720.5 }],
  ["a negative latency", { latencyMs: -1 }],
  ["a latency that is not finite", { latencyMs: Infinity }],
  ["a negative ad count", { adCount: -1 }],
  ["a fractional ad count", { adCount: 1.5 }],
  ["an unknown type", { type: "rtmp" }],
  ["an invalid source id", { sourceId: "Site A" }],
])("rejects %s", (_name, overrides) => {
  const result = streamSchema.safeParse({ ...buildStream(), ...overrides });

  expect(result.success).toBe(false);
});

test("normalizes the URL so that equivalent links match", () => {
  const upper = streamSchema.parse(buildStream({ url: "HTTPS://A.test" }));
  const lower = streamSchema.parse(buildStream({ url: "https://a.test/" }));

  expect(upper.url).toBe(lower.url);
});
