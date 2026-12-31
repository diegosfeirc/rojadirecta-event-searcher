import { createCipheriv } from "node:crypto";
import { expect, test } from "vitest";
import { readVideoHeight } from "../../src/measurement/readVideoHeight.ts";
import {
  delayVideo,
  SEGMENT_1080P,
  SEGMENT_720P,
} from "../support/segments.ts";

const KB = 1024;

test("reads the height of the video, without its padding", () => {
  expect(readVideoHeight(SEGMENT_720P)).toBe(720);
  // H.264 stores 1088 lines and says how many to crop.
  expect(readVideoHeight(SEGMENT_1080P)).toBe(1080);
});

test("reads a segment that was cut in the middle of a packet", () => {
  expect(readVideoHeight(SEGMENT_720P.subarray(0, 10_001))).toBe(720);
});

test("finds the height only once enough bytes arrive", () => {
  const segment = delayVideo(SEGMENT_720P, 300 * KB);

  expect(readVideoHeight(segment.subarray(0, 256 * KB))).toBeUndefined();
  expect(readVideoHeight(segment)).toBe(720);
});

test.each([
  ["nothing", Buffer.alloc(0)],
  ["a web page", Buffer.from("<!DOCTYPE html><html></html>".repeat(100))],
  [
    "an encrypted segment",
    createCipheriv(
      "aes-128-cbc",
      Buffer.alloc(16, 1),
      Buffer.alloc(16, 2),
    ).update(SEGMENT_720P),
  ],
  ["packets without video", delayVideo(Buffer.alloc(0), 10 * KB)],
])("gives nothing for %s", (_name, bytes) => {
  expect(readVideoHeight(bytes)).toBeUndefined();
});
