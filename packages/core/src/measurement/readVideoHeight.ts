// CommonJS without named exports: it can only be imported whole.
import muxjs from "mux.js";

/** What comes before each unit of H.264. */
const START_CODE = Buffer.from([0, 0, 1]);
/** The type of the unit with the height: the sequence parameter set. */
const PARAMETERS = 7;
/** Far more than those parameters take. */
const MAX_PARAMETERS_BYTES = 1_000;

/**
 * Reads the height of the video from the first bytes of an MPEG-TS segment with
 * H.264. The bytes may start and end anywhere.
 * @returns undefined when they do not say it: another format, an encrypted
 * segment, or one whose video parameters come later
 */
export const readVideoHeight = (bytes: Uint8Array): number | undefined => {
  try {
    const parameters = findParameters(extractVideo(bytes));
    const height = parameters && readHeight(parameters);
    return Number.isInteger(height) && Number(height) > 0 ? height : undefined;
  } catch {
    return undefined; // The parser trusts its input, and this one comes from a site.
  }
};

const extractVideo = (bytes: Uint8Array): Buffer => {
  const { mp2t } = muxjs;
  const parts: Uint8Array[] = [];
  const packets = new mp2t.TransportPacketStream();
  packets
    .pipe(new mp2t.TransportParseStream())
    .pipe(new mp2t.ElementaryStream())
    .on("data", ({ type, data }) => {
      if (type === "video" && data) parts.push(data);
    });
  packets.push(bytes);
  packets.flush();
  return Buffer.concat(parts);
};

/**
 * The first parameters, from their start code. Only they are given to the
 * H.264 parser: with the whole video of a hostile site it can take minutes.
 */
const findParameters = (video: Buffer): Buffer | undefined => {
  let start = video.indexOf(START_CODE);
  while (start >= 0) {
    const header = video[start + START_CODE.length] ?? 0;
    if ((header & 0x1f) === PARAMETERS) {
      return video.subarray(start, start + MAX_PARAMETERS_BYTES);
    }
    start = video.indexOf(START_CODE, start + START_CODE.length);
  }
  return undefined;
};

const readHeight = (parameters: Uint8Array): number | undefined => {
  let height: number | undefined;
  const units = new muxjs.codecs.h264.H264Stream();
  units.on("data", ({ config }) => {
    height ??= config?.height;
  });
  units.push({ type: "video", data: parameters });
  units.flush();
  return height;
};
