import { describe, expect, test } from "vitest";
import { parseHls } from "../../src/measurement/parseHls.ts";

const URL = "http://cdn.test/live/index.m3u8";

const variantOf = (attributes: string) =>
  parseHls(`#EXTM3U\n#EXT-X-STREAM-INF:${attributes}\nv.m3u8`, URL).variants[0];

const segmentsOf = (text: string) =>
  parseHls(`#EXTM3U\n${text}`, URL).variants[0]?.playlist?.segments.map(
    ({ url, range }) => [url.replace("http://cdn.test/live/", ""), range],
  );

describe("the attributes of a variant", () => {
  test.each([
    ["commas inside quotes", `CODECS="avc1,mp4a",RESOLUTION=1280x720`],
    ["an equals sign inside quotes", `NAME="RESOLUTION=1x1",RESOLUTION=1x720`],
    ["spaces around", ` NAME = "a" , RESOLUTION = 1280x720 `],
    ["a capital X", "RESOLUTION=1280X720"],
    ["names without a value", "a,b,,RESOLUTION=1280x720,c"],
    ["a name that only ends the same", "RESOLUTION=1x720,MAX-RESOLUTION=1x9"],
    ["a quote that never ends", `RESOLUTION=1280x720,NAME="a,RESOLUTION=1x1`],
  ])("are read with %s", (_name, attributes) => {
    expect(variantOf(attributes)?.height).toBe(720);
  });

  test.each([
    "1280",
    "1280x",
    "x",
    "1280x-720",
    "1280x7e2",
    "1x99999999999999999",
  ])("give no height for %s", (resolution) => {
    const variant = variantOf(`BANDWIDTH=5,RESOLUTION=${resolution}`);

    expect(variant).toMatchObject({ height: undefined, bandwidth: 5 });
  });
});

test("reads lines that end in CRLF, after a BOM, with blanks and unknown tags", () => {
  const lines = [
    "\uFEFF#EXTM3U",
    "",
    "#EXT-X-NEW:a=1",
    "# a comment",
    '#EXT-X-I-FRAME-STREAM-INF:RESOLUTION=1x1080,URI="i.m3u8"',
    "#EXT-X-STREAM-INF:RESOLUTION=1280x720",
    "#EXT-X-NEW",
    "  ",
    "a.m3u8",
    "",
  ];

  expect(parseHls(lines.join("\r\n"), URL)).toEqual({
    kind: "master",
    variants: [{ playlistUrl: "http://cdn.test/live/a.m3u8", height: 720 }],
    playlistUrls: ["http://cdn.test/live/a.m3u8"],
  });
});

describe("the segments", () => {
  test("are only the last ones", () => {
    const text = [1, 2, 3, 4, 5].map((n) => `#EXTINF:4,\n${n}.ts\n`).join("");

    expect(segmentsOf(text)?.map(([uri]) => uri)).toEqual([
      "3.ts",
      "4.ts",
      "5.ts",
    ]);
  });

  test("continue the range before when theirs has no offset", () => {
    expect(
      segmentsOf(`#EXTINF:4,
#EXT-X-BYTERANGE:100@50
a.ts
#EXTINF:4,
#EXT-X-BYTERANGE:200
a.ts
#EXTINF:4,
#EXT-X-BYTERANGE:300
a.ts`),
    ).toEqual([
      ["a.ts", { offset: 50, length: 100 }],
      ["a.ts", { offset: 150, length: 200 }],
      ["a.ts", { offset: 350, length: 300 }],
    ]);
  });

  test("do not continue the range of another file, nor take a broken one", () => {
    expect(
      segmentsOf(`#EXT-X-BYTERANGE:100@50
a.ts
#EXT-X-BYTERANGE:200
b.ts
#EXT-X-BYTERANGE:x@1
c.ts`),
    ).toEqual([
      ["a.ts", { offset: 50, length: 100 }],
      ["b.ts", { offset: 0, length: 200 }],
      ["c.ts", undefined],
    ]);
  });
});

// A regular expression that goes back over the line takes minutes with these.
describe("takes a time that only grows with the text", () => {
  test("with a long line of names without a value", () => {
    const variant = variantOf("a,".repeat(2_000_000));

    expect(variant?.playlistUrl).toBe("http://cdn.test/live/v.m3u8");
  });

  test("with many lines that have spaces inside a value", () => {
    const text = Array.from(
      { length: 500 },
      (_, index) =>
        `#EXT-X-STREAM-INF:A=x${" ".repeat(8_000)}y,RESOLUTION=1x${index + 1}\n${index}\n`,
    ).join("");
    const { variants } = parseHls(`#EXTM3U\n${text}`, URL);

    expect(variants).toHaveLength(500);
    expect(variants.at(-1)?.height).toBe(500);
  });

  test("with many addresses relative to a very long one", () => {
    const url = `${URL}?${"a".repeat(1_000_000)}`;
    const text = `#EXTM3U\n${"#EXT-X-STREAM-INF:\na\n".repeat(50_000)}`;

    expect(parseHls(text, url).variants).toEqual([]);
  });
});
