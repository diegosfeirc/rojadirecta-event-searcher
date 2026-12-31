import { expect, test } from "vitest";
import {
  BrowserClosedError,
  BrowserLaunchError,
  ConfigError,
  EventNotFoundError,
  PlaybackError,
  ScraperError,
  SourceTimeoutError,
  SourceUnavailableError,
  StreamNotFoundError,
} from "../src/errors.ts";

test("every error is a ScraperError with its own name", () => {
  const errors = [
    new BrowserLaunchError("no browser"),
    new BrowserClosedError(),
    new SourceUnavailableError("http://site.test/", "no events"),
    new SourceTimeoutError("site-a", 30_000),
    new EventNotFoundError("A - B"),
    new StreamNotFoundError("A - B", 720, []),
    new PlaybackError("stalled"),
    new ConfigError(["MINIMUM_QUALITY: must be a whole number"]),
  ];

  for (const error of errors) {
    expect(error).toBeInstanceOf(ScraperError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(error.constructor.name);
  }
});

test("keeps the original error as the cause", () => {
  const cause = new Error("original");

  expect(new BrowserLaunchError("failed", { cause }).cause).toBe(cause);
  expect(new BrowserClosedError({ cause }).cause).toBe(cause);
  expect(new PlaybackError("failed", { cause }).cause).toBe(cause);
  expect(
    new SourceUnavailableError("http://x/", "failed", { cause }).cause,
  ).toBe(cause);
});

test("carries the data of the failure", () => {
  const attempts = [{ url: "http://a.test/", reason: "timed out" }];
  const notFound = new StreamNotFoundError("A - B", 720, attempts);

  expect(new SourceUnavailableError("http://site.test/", "x").url).toBe(
    "http://site.test/",
  );
  expect(new SourceTimeoutError("site-a", 30_000)).toMatchObject({
    sourceId: "site-a",
    timeoutMs: 30_000,
  });
  expect(new EventNotFoundError("A - B").eventName).toBe("A - B");
  expect(notFound).toMatchObject({
    eventName: "A - B",
    minimumQuality: 720,
    attempts,
  });
  expect(notFound.message).toContain("1 tried");
});

test("ConfigError lists its problems apart from the message", () => {
  const problems = ["MINIMUM_QUALITY: must be a whole number"];
  const error = new ConfigError(problems);

  expect(error.problems).toEqual(problems);
  expect(error.message).toContain(".env.example");
  expect(error.message).not.toContain("MINIMUM_QUALITY");
});
