// CommonJS without named exports: it can only be imported whole.
import muxjs from "mux.js";

/**
 * Reads the height of the video from the first bytes of an MPEG-TS segment with
 * H.264. The bytes may start and end anywhere.
 * @returns undefined when they do not say it: another format, an encrypted
 * segment, or one whose video parameters come later
 */
export const readVideoHeight = (bytes: Uint8Array): number | undefined => {
  const { mp2t, codecs } = muxjs;
  let height: number | undefined;
  const packets = new mp2t.TransportPacketStream();
  packets
    .pipe(new mp2t.TransportParseStream())
    .pipe(new mp2t.ElementaryStream())
    .pipe(new codecs.h264.H264Stream())
    .on("data", ({ nalUnitType, config }) => {
      if (nalUnitType === "seq_parameter_set_rbsp") height ??= config?.height;
    });
  try {
    packets.push(bytes);
    packets.flush();
  } catch {
    // The parser trusts its input, and this one comes from a site.
  }
  return Number.isInteger(height) && Number(height) > 0 ? height : undefined;
};
