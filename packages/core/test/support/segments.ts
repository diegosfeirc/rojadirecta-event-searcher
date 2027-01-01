import { readFileSync } from "node:fs";

const read = (name: string) =>
  readFileSync(new URL(`./segments/${name}`, import.meta.url));

/** One second of synthetic video. See segments/README.md. */
export const SEGMENT_720P = read("720p.mpegts");
export const SEGMENT_1080P = read("1080p.mpegts");

const PACKET_BYTES = 188;

/** At least `bytes` of null packets, which players skip, before the segment. */
export const delayVideo = (segment: Buffer, bytes: number): Buffer => {
  const packet = Buffer.alloc(PACKET_BYTES, 0xff);
  packet.set([0x47, 0x1f, 0xff, 0x10]); // sync byte and the PID of null packets
  const padding = Array<Buffer>(Math.ceil(bytes / PACKET_BYTES)).fill(packet);
  return Buffer.concat([...padding, segment]);
};
