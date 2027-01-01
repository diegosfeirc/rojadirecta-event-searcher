import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { parseDash } from "../../src/measurement/parseDash.ts";
import { mpd } from "../support/manifests.ts";

const MPD_URL = "http://cdn.test/live/manifest.mpd?token=1";
const START = "2026-01-01T00:00:00Z";

beforeEach(() => {
  // 100 seconds after the stream of `mpd` and `levels` began.
  vi.useFakeTimers({ now: Date.parse(START) + 100_000, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const byDuration = (attributes: string, media = "$Number$") =>
  `<SegmentTemplate media="${media}" ${attributes}/>`;
const byTimeline = (
  entries: string,
  attributes = "",
  media = "$Number$-$Time$",
) =>
  `<SegmentTemplate media="${media}" ${attributes}><SegmentTimeline>${entries}</SegmentTimeline></SegmentTemplate>`;

interface Levels {
  root?: string;
  /** What comes before the last period. */
  before?: string;
  periodAttributes?: string;
  period?: string;
  set?: string;
  setAttributes?: string;
  item?: string;
  itemAttributes?: string;
}

/** A live MPD with a single representation, and something in each level. */
const levels = ({
  root = "",
  before = "",
  periodAttributes = "",
  period = "",
  set = "",
  setAttributes = `mimeType="video/mp4"`,
  item = "",
  itemAttributes = "",
}: Levels) =>
  `<MPD type="dynamic" availabilityStartTime="${START}">${root}${before}
<Period ${periodAttributes}>${period}<AdaptationSet ${setAttributes}>${set}
<Representation id="v" bandwidth="5" ${itemAttributes}>${item}</Representation>
</AdaptationSet></Period></MPD>`;

/** The last segments of the first variant, without the folder of the MPD. */
const segmentsOf = (text: string) =>
  parseDash(text, MPD_URL)?.[0]?.playlist?.segments.map(({ url }) =>
    url.replace("http://cdn.test/live/", ""),
  );

describe("the variants", () => {
  test("gives the video ones, with what they say", () => {
    expect(parseDash(mpd(), MPD_URL)).toEqual(
      [720, 1080].map((height) => ({
        id: `v${height}`,
        height,
        bandwidth: height * 1000,
        playlistUrl: MPD_URL,
        playlist: {
          ended: false,
          segments: [9, 10, 11].map((number) => ({
            url: `http://cdn.test/live/v${height}-${number}.m4s`,
          })),
        },
      })),
    );
  });

  test.each([
    ["contentType", `contentType="audio"`, "", 0],
    ["the type of the representation", "", `mimeType="audio/mp4"`, 0],
    ["text in MP4", `mimeType="application/mp4"`, `codecs="stpp"`, 0],
    ["an audio codec", "", `codecs="mp4a.40.2"`, 0],
    ["a video codec", "", `codecs="hvc1.1.6.L93.B0"`, 1],
    ["a height", "", `height="720"`, 1],
    ["nothing", "", "", 0],
  ])("tells video by %s", (_name, setAttributes, itemAttributes, count) => {
    expect(
      parseDash(levels({ setAttributes, itemAttributes }), MPD_URL),
    ).toHaveLength(count);
  });

  test("has ended when it is static, or does not say its type", () => {
    const ended = [
      { ended: true, segments: [] },
      { ended: true, segments: [] },
    ];
    const text = mpd({ live: false });

    for (const one of [text, text.replace(`type="static"`, "")]) {
      expect(parseDash(one, MPD_URL)?.map(({ playlist }) => playlist)).toEqual(
        ended,
      );
    }
  });

  test("are found after many audio ones", () => {
    const audio = `<AdaptationSet mimeType="audio/mp4">${`<Representation id="a"/>`.repeat(60)}</AdaptationSet>`;
    const text = levels({}).replace("<AdaptationSet", `${audio}<AdaptationSet`);

    expect(parseDash(text, MPD_URL)?.map(({ id }) => id)).toEqual(["v"]);
  });

  test.each([
    ["another document", "<html><MPD/></html>"],
    ["an MPD without periods", "<MPD/>"],
    ["text", "MPD"],
  ])("are not in %s", (_name, text) => {
    expect(parseDash(text, MPD_URL)).toBeUndefined();
  });
});

describe("the last segments by duration", () => {
  test.each([
    // In 100 seconds, 50 segments of 2 seconds are complete.
    ["from number 1", `duration="2"`, ["48", "49", "50"]],
    [
      "from its first number",
      `duration="2" startNumber="0"`,
      ["47", "48", "49"],
    ],
    [
      "in its time scale",
      `duration="180000" timescale="90000"`,
      ["48", "49", "50"],
    ],
    ["up to its last number", `duration="2" endNumber="9"`, ["7", "8", "9"]],
    ["when only two are complete", `duration="45"`, ["1", "2"]],
    ["when none is complete", `duration="101"`, []],
    [
      "when they are tiny, without listing the others",
      `duration="1" timescale="1000000"`,
      ["99999998", "99999999", "100000000"],
    ],
  ])("%s", (_name, attributes, expected) => {
    expect(segmentsOf(levels({ set: byDuration(attributes) }))).toEqual(
      expected,
    );
  });

  test("count from the start of the last period", () => {
    const set = byDuration(`duration="2"`);

    expect(
      segmentsOf(levels({ periodAttributes: `start="PT1M"`, set })),
    ).toEqual(["18", "19", "20"]);
    // One that does not say it begins where the one before it ends.
    expect(
      segmentsOf(
        levels({ before: `<Period start="PT10S" duration="PT1M"/>`, set }),
      ),
    ).toEqual(["13", "14", "15"]);
  });

  test("are the ones of the last period that already started", () => {
    const next = (start: string) =>
      levels({ set: byDuration(`duration="2"`) }).replace(
        "</MPD>",
        `<Period start="${start}"><AdaptationSet contentType="video">${byDuration(`duration="2"`, "next-$Number$")}<Representation/></AdaptationSet></Period></MPD>`,
      );

    expect(segmentsOf(next("PT101S"))).toEqual(["48", "49", "50"]);
    expect(segmentsOf(next("PT95S"))).toEqual(["next-1", "next-2"]);
  });

  test("have a time that starts at the offset of the presentation", () => {
    const attributes = `duration="20" timescale="10" presentationTimeOffset="500"`;

    expect(
      segmentsOf(levels({ set: byDuration(attributes, "$Time$") })),
    ).toEqual(["1440", "1460", "1480"]);
  });

  test.each([
    ["with another zone", "2026-01-01T01:00:00+01:00", ["48", "49", "50"]],
    ["without a zone, which is UTC", "2026-01-01T00:00:00", ["48", "49", "50"]],
    ["in the future", "2030-01-01T00:00:00Z", []],
    ["that is not a date", "soon", []],
    [
      "in 1970, without a window",
      "1970-01-01T00:00:00Z",
      ["883612848", "883612849", "883612850"],
    ],
  ])("with a start %s", (_name, start, expected) => {
    const text = levels({ set: byDuration(`duration="2"`) });

    expect(segmentsOf(text.replace(START, start))).toEqual(expected);
  });
});

describe("the last segments of a timeline", () => {
  test.each([
    ["in a run", `<S t="10" d="2" r="4"/>`, ["3-14", "4-16", "5-18"]],
    [
      "across runs",
      `<S t="10" d="2" r="4"/><S d="3"/><S t="90" d="5"/>`,
      ["5-18", "6-20", "7-90"],
    ],
    ["when it has one", `<S t="7" d="2"/>`, ["1-7"]],
    [
      "that repeat until the next entry",
      `<S t="0" d="2" r="-1"/><S t="20" d="2"/>`,
      ["9-16", "10-18", "11-20"],
    ],
    [
      "that repeat until now",
      `<S t="0" d="2" r="-1"/>`,
      ["48-94", "49-96", "50-98"],
    ],
    [
      "that repeat a thousand million times",
      `<S t="0" d="1" r="999999999"/>`,
      ["999999998-999999997", "999999999-999999998", "1000000000-999999999"],
    ],
    [
      "that repeat until a far entry",
      `<S t="0" d="1" r="-1"/><S t="900000000" d="1"/>`,
      ["899999999-899999998", "900000000-899999999", "900000001-900000000"],
    ],
    [
      "with times bigger than a safe integer",
      `<S t="17671392000000001" d="20000000" r="1"/>`,
      ["1-17671392000000001", "2-17671392020000001"],
    ],
    ["when it is empty", "", []],
  ])("%s", (_name, entries, expected) => {
    expect(segmentsOf(levels({ set: byTimeline(entries) }))).toEqual(expected);
  });

  test("repeat until now in the time of the media", () => {
    const attributes = `timescale="10" presentationTimeOffset="500"`;

    expect(
      segmentsOf(
        levels({ set: byTimeline(`<S t="500" d="20" r="-1"/>`, attributes) }),
      ),
    ).toEqual(["48-1440", "49-1460", "50-1480"]);
  });
});

test("gives the last segments of a list", () => {
  const list = ["a", "b", "c", "d"]
    .map((name) => `<SegmentURL media="${name}.m4s"/>`)
    .join("");

  expect(
    segmentsOf(
      levels({ set: `<SegmentList duration="2">${list}</SegmentList>` }),
    ),
  ).toEqual(["b.m4s", "c.m4s", "d.m4s"]);
});

test.each([
  ["a base", "<SegmentBase/>"],
  ["nothing", ""],
])("gives no segments for %s", (_name, set) => {
  expect(segmentsOf(levels({ set }))).toEqual([]);
});

test("inherits the template, and the lower level wins", () => {
  const text = levels({
    period: byDuration(
      `duration="2" timescale="1" startNumber="5"`,
      "p-$Number$",
    ),
    set: `<SegmentTemplate startNumber="1"/>`,
    item: `<SegmentTemplate media="v-$Number$"/>`,
  });

  expect(segmentsOf(text)).toEqual(["v-48", "v-49", "v-50"]);
});

test("resolves the first address of each level", () => {
  const text = levels({
    root: "<BaseURL>http://a.test/x/</BaseURL><BaseURL>http://b.test/</BaseURL>",
    period: "<BaseURL>p/</BaseURL>",
    set: `<BaseURL serviceLocation="s">../s/</BaseURL>${byDuration(`duration="45"`, "$Number$.m4s?a=1&amp;b=2")}`,
    item: "<BaseURL>v/</BaseURL>",
  });

  expect(segmentsOf(text)).toEqual([
    "http://a.test/x/s/v/1.m4s?a=1&b=2",
    "http://a.test/x/s/v/2.m4s?a=1&b=2",
  ]);
});

test.each([
  ["every name", "$RepresentationID$/$Bandwidth$/$Number$/$Time$", "v/5/1/0"],
  ["zeros", "$Number%05d$-$Time%03d$", "00001-000"],
  [
    "no more zeros than a number needs",
    "$Number%0900000000d$",
    "0".repeat(19) + "1",
  ],
  ["a dollar", "$$$Number$$$", "$1$"],
  ["an unknown name as it is", "$Other$-$Number$", "$Other$-1"],
  ["an encoded space", "a%20b-$Number$", "a%20b-1"],
])("fills in %s", (_name, media, expected) => {
  expect(
    segmentsOf(levels({ set: byDuration(`duration="60"`, media) })),
  ).toEqual([expected]);
});

describe("gives no segments, and does not fail, for", () => {
  test.each([
    ["a duration of zero", byDuration(`duration="0"`)],
    ["a negative duration", byDuration(`duration="-1"`)],
    ["a fraction", byDuration(`duration="0.5"`)],
    ["no duration", byDuration("")],
    [
      "a time scale that is not a number",
      byDuration(`duration="1" timescale="x"`),
    ],
    ["a time scale of zero", byDuration(`duration="1" timescale="0"`)],
    [
      "a number with a thousand digits",
      byDuration(`duration="1" startNumber="${"9".repeat(1_000)}"`),
    ],
    ["an entry without a duration", byTimeline(`<S t="0" r="3"/>`)],
    ["an entry that lasts nothing", byTimeline(`<S t="0" d="0" r="3"/>`)],
    ["an entry that goes back", byTimeline(`<S t="0" d="-1" r="3"/>`)],
    ["a repetition that is not a number", byTimeline(`<S d="1" r="1e9"/>`)],
    ["a time that is not a number", byTimeline(`<S t="x" d="1"/>`)],
    [
      "an address that is too long",
      byDuration(`duration="2"`, `${"a".repeat(8_001)}$Number$`),
    ],
  ])("%s", (_name, set) => {
    expect(segmentsOf(levels({ set }))).toEqual([]);
  });

  test("a start of the period that is not a duration", () => {
    expect(
      segmentsOf(
        levels({
          periodAttributes: `start="10 seconds"`,
          set: byDuration(`duration="2"`),
        }),
      ),
    ).toEqual([]);
  });
});

// Another XML parser needed minutes for some of these, and another reader of
// MPDs all the memory: the test would not fail by a little, it would not end.
describe("is not stopped by", () => {
  test("many variants with many entries", () => {
    const entries = `<S t="0" d="1" r="9"/>`.repeat(20_000);
    const items = `<Representation id="v" height="1"/>`.repeat(50_000);
    const text = `<MPD type="dynamic" availabilityStartTime="${START}"><Period><AdaptationSet>${byTimeline(entries)}${items}</AdaptationSet></Period></MPD>`;

    expect(parseDash(text, MPD_URL)).toHaveLength(50);
  });

  test.each([
    ["attributes", (name: string) => `<SegmentTemplate ${name}="1"/>`],
    ["tags", (name: string) => `<${name}/>`],
  ])("many different %s, with many variants", (kind, write) => {
    const names = Array.from({ length: 200_000 }, (_, i) => `a${i}`);
    const many =
      kind === "attributes"
        ? write(names.join(`="1" `))
        : names.map(write).join("");
    const set = `${many}${`<Representation id="v" height="1"/>`.repeat(49)}`;
    const variants = parseDash(
      levels({ period: byDuration(`duration="45"`, "$Number$"), set }),
      MPD_URL,
    );

    expect(variants).toHaveLength(50);
    expect(variants?.[49]?.playlist?.segments.map(({ url }) => url)).toEqual([
      "http://cdn.test/live/1",
      "http://cdn.test/live/2",
    ]);
  });

  test("a long type that many representations inherit", () => {
    const set = "<Representation/>".repeat(40_000);
    const setAttributes = `mimeType="${"a/".repeat(1_000_000)}"`;

    expect(parseDash(levels({ set, setAttributes }), MPD_URL)).toEqual([]);
  });

  test("a long value that the template repeats", () => {
    const text = levels({
      set: byDuration(`duration="60"`, "$Bandwidth$".repeat(500)),
    }).replace(`bandwidth="5"`, `bandwidth="${"9".repeat(900_000)}"`);

    expect(segmentsOf(text)?.[0]).toHaveLength("$Bandwidth$".length * 500);
  });

  test("a false root in a comment", () => {
    const text = mpd().replace("<MPD", `<!-- <MPD a="b"> --><MPD`);

    expect(parseDash(text, MPD_URL)).toHaveLength(2);
  });

  test("many different tags", () => {
    const tags = Array.from({ length: 60_000 }, (_, i) => `<a${i}></a${i}>`);
    const text = levels({ set: byDuration(`duration="45"`) + tags.join("") });

    expect(segmentsOf(text)).toEqual(["1", "2"]);
  });

  test.each([
    ["tags that are never closed", `<MPD>${"<a>".repeat(300_000)}`],
    ["tags that never end", `<MPD>${"<".repeat(900_000)}`],
    [
      "an entity that grows",
      `<!DOCTYPE a [<!ENTITY a "${"x".repeat(9_000)}">]><MPD>${"<a>&a;</a>".repeat(50_000)}</MPD>`,
    ],
  ])("%s", (_name, text) => {
    expect(() => parseDash(text, MPD_URL)).toThrow();
  });
});
