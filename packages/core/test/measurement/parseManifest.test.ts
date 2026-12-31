import { describe, expect, test } from "vitest";
import { parseManifest } from "../../src/measurement/parseManifest.ts";
import { hlsMaster, hlsPlaylist, mpd } from "../support/manifests.ts";

const URL = "http://cdn.test/live/index.m3u8?token=1";
const MPD_URL = "http://cdn.test/live/manifest.mpd";

describe("HLS", () => {
  test("reads the variants of a master, with their URLs absolute", () => {
    const manifest = parseManifest(
      hlsMaster([
        { uri: "720/index.m3u8?a=1", height: 720, bandwidth: 2_000_000 },
        { uri: "//other.test/1080.m3u8", height: 1080, bandwidth: 5_000_000 },
      ]),
      URL,
    );

    expect(manifest).toEqual({
      kind: "master",
      variants: [
        {
          playlistUrl: "http://cdn.test/live/720/index.m3u8?a=1",
          height: 720,
          bandwidth: 2_000_000,
        },
        {
          playlistUrl: "http://other.test/1080.m3u8",
          height: 1080,
          bandwidth: 5_000_000,
        },
      ],
      playlistUrls: [
        "http://cdn.test/live/720/index.m3u8?a=1",
        "http://other.test/1080.m3u8",
      ],
    });
  });

  test("leaves the height out when the master has no RESOLUTION, or a useless one", () => {
    const manifest = parseManifest(
      hlsMaster([{ uri: "a.m3u8" }, { uri: "b.m3u8", height: 0 }]),
      URL,
    );

    expect(manifest?.variants.map(({ height }) => height)).toEqual([
      undefined,
      undefined,
    ]);
  });

  test("keeps audio out of the variants, but among the playlists it knows", () => {
    const manifest = parseManifest(
      hlsMaster(
        [
          { uri: "video.m3u8", codecs: "avc1.4d401f,mp4a.40.2" },
          { uri: "only-audio.m3u8", codecs: "mp4a.40.2" },
          { uri: "spanish.m3u8" },
        ],
        `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="es",URI="spanish.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",NAME="es",URI="subs.m3u8"`,
      ),
      URL,
    );

    expect(manifest?.variants.map(({ playlistUrl }) => playlistUrl)).toEqual([
      "http://cdn.test/live/video.m3u8",
    ]);
    expect(manifest?.playlistUrls).toEqual(
      expect.arrayContaining([
        "http://cdn.test/live/only-audio.m3u8",
        "http://cdn.test/live/spanish.m3u8",
        "http://cdn.test/live/subs.m3u8",
      ]),
    );
  });

  test("reads a live playlist without a master", () => {
    expect(
      parseManifest(hlsPlaylist(["1.ts", "/2.ts", "http://x.test/3"]), URL),
    ).toEqual({
      kind: "media",
      variants: [
        {
          playlistUrl: URL,
          playlist: {
            ended: false,
            segments: [
              { url: "http://cdn.test/live/1.ts" },
              { url: "http://cdn.test/2.ts" },
              { url: "http://x.test/3" },
            ],
          },
        },
      ],
      playlistUrls: [],
    });
  });

  test("tells a playlist that ended", () => {
    const manifest = parseManifest(hlsPlaylist(["1.ts"], { ended: true }), URL);

    expect(manifest?.variants[0]?.playlist?.ended).toBe(true);
  });

  test("reads the byte range of a segment, and drops one that is not on the web", () => {
    const manifest = parseManifest(
      `#EXTM3U
#EXTINF:4,
#EXT-X-BYTERANGE:1000@500
all.ts
#EXTINF:4,
data:video/mp2t;base64,AAAA`,
      URL,
    );

    expect(manifest?.variants[0]?.playlist?.segments).toEqual([
      {
        url: "http://cdn.test/live/all.ts",
        range: { offset: 500, length: 1000 },
      },
    ]);
  });
});

describe("DASH", () => {
  test("reads the video of a live MPD, and does not take it for one that ended", () => {
    const manifest = parseManifest(mpd(), MPD_URL);

    expect(manifest?.kind).toBe("master");
    expect(
      manifest?.variants.map(({ id, height, bandwidth, playlistUrl }) => ({
        id,
        height,
        bandwidth,
        playlistUrl,
      })),
    ).toEqual([
      { id: "v720", height: 720, bandwidth: 720_000, playlistUrl: MPD_URL },
      { id: "v1080", height: 1080, bandwidth: 1_080_000, playlistUrl: MPD_URL },
    ]);
    const playlist = manifest?.variants[0]?.playlist;
    expect(playlist?.ended).toBe(false);
    expect(playlist?.segments).toHaveLength(5);
    expect(playlist?.segments.at(-1)).toEqual({
      url: "http://cdn.test/live/v720-11.m4s",
    });
  });

  test("tells that a static MPD ended", () => {
    const manifest = parseManifest(mpd({ live: false }), MPD_URL);

    expect(manifest?.variants.map(({ playlist }) => playlist?.ended)).toEqual([
      true,
      true,
    ]);
  });

  test.each([
    ["no window", ""],
    ["a window of centuries", `timeShiftBufferDepth="P900Y"`],
  ])(
    "lists only the last segments of a stream that began in 1970 with %s",
    (_name, window) => {
      const text = mpd({
        attributes: window,
        template: `<SegmentTemplate media="$Number$.m4s" duration="2" timescale="1" startNumber="1"/>`,
      }).replace("2026-01-01T", "1970-01-01T");

      const segments = parseManifest(text, MPD_URL)?.variants[0]?.playlist
        ?.segments;

      expect(segments?.length).toBeGreaterThan(20);
      expect(segments?.length).toBeLessThan(40);
    },
  );
});

test.each([
  ["nothing", ""],
  ["a web page", "<!DOCTYPE html><html><body>#EXTM3U</body></html>"],
  ["JSON", `{"url":"http://cdn.test/index.m3u8"}`],
  ["an MPD cut in the middle", mpd().slice(0, 300)],
])("gives nothing for %s", (_name, text) => {
  expect(parseManifest(text, URL)).toBeUndefined();
});
