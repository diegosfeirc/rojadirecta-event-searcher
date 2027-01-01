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

// What it reads from an MPD is tested in parseDash.test.ts.
describe("DASH", () => {
  test("gives the variants of a live MPD as the ones of a master", () => {
    const manifest = parseManifest(mpd(), MPD_URL);

    expect(manifest).toMatchObject({ kind: "master", playlistUrls: [] });
    expect(
      manifest?.variants.map(({ height, playlist }) => [
        height,
        playlist?.ended,
      ]),
    ).toEqual([
      [720, false],
      [1080, false],
    ]);
  });

  test("tells that a static MPD ended", () => {
    const manifest = parseManifest(mpd({ live: false }), MPD_URL);

    expect(manifest?.variants.map(({ playlist }) => playlist?.ended)).toEqual([
      true,
      true,
    ]);
  });

  test("leaves out a height that makes no sense", () => {
    const text = mpd({ heights: [0] }).replace(
      `bandwidth="0"`,
      `bandwidth="x"`,
    );

    expect(parseManifest(text, MPD_URL)?.variants[0]).toMatchObject({
      height: undefined,
      bandwidth: undefined,
    });
  });
});

test.each([
  ["nothing", ""],
  ["a web page", "<!DOCTYPE html><html><body>#EXTM3U</body></html>"],
  ["JSON", `{"url":"http://cdn.test/index.m3u8"}`],
  ["an MPD cut in the middle", mpd().slice(0, 300)],
])("gives nothing for %s", (_name, text) => {
  expect(parseManifest(text, URL)).toBeUndefined();
});
