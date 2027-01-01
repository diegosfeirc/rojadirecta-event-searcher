import { createCipheriv } from "node:crypto";
import { describe, expect, test } from "vitest";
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

// A parser that copies all it has for each packet takes minutes with these.
describe("takes a time that only grows with the segment", () => {
  const PACKET = 188;
  const PACKETS = 22_000;
  const VIDEO_PID = 0x100;
  const [tables, rest] = [
    SEGMENT_720P.subarray(0, 3 * PACKET),
    SEGMENT_720P.subarray(3 * PACKET),
  ];

  /** A packet of video, which starts a new part of it or continues the last. */
  const packetOf = (payload: number[], startsPart: boolean) => {
    const header = [0x47, (startsPart ? 0x40 : 0) | (VIDEO_PID >> 8), 0, 0x10];
    const part = startsPart ? [0, 0, 1, 0xe0, 0, 0, 0x80, 0, 0] : [];
    return Buffer.alloc(PACKET, 0xff).fill(
      Buffer.from([...header, ...part, ...payload]),
      0,
      header.length + part.length + payload.length,
    );
  };

  test("with a picture that never ends, in many parts", () => {
    const picture = packetOf([0, 0, 1, 0x41], true);
    const more = Array<Buffer>(PACKETS).fill(packetOf([], true));

    expect(
      readVideoHeight(Buffer.concat([tables, picture, ...more, rest])),
    ).toBe(720);
  });

  test("with a very long message full of bytes to remove", () => {
    const message = packetOf([0, 0, 1, 0x06], true);
    // 184 bytes of payload: each packet continues the pattern of the last one.
    const more = Array.from({ length: PACKETS }, (_, packet) =>
      packetOf(
        Array.from({ length: 184 }, (_byte, index) =>
          (packet * 184 + index) % 3 === 2 ? 3 : 0,
        ),
        false,
      ),
    );

    expect(
      readVideoHeight(Buffer.concat([tables, message, ...more, rest])),
    ).toBe(720);
  });
});
