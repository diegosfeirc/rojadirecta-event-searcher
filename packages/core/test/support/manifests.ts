/** Builders of the manifests that players ask for, written by hand. */

interface HlsVariant {
  uri: string;
  height?: number;
  bandwidth?: number;
  codecs?: string;
}

export const hlsMaster = (variants: HlsVariant[], extraLines = "") =>
  [
    "#EXTM3U",
    extraLines,
    ...variants.map(({ uri, height, bandwidth = 1_000_000, codecs }) =>
      [
        `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth}`,
        height === undefined ? "" : `,RESOLUTION=1280x${height}`,
        codecs === undefined ? "" : `,CODECS="${codecs}"`,
        `\n${uri}`,
      ].join(""),
    ),
  ].join("\n");

export const hlsPlaylist = (
  segments: string[],
  { ended = false }: { ended?: boolean } = {},
) =>
  [
    "#EXTM3U",
    "#EXT-X-TARGETDURATION:4",
    ...segments.map((uri) => `#EXTINF:4,\n${uri}`),
    ended ? "#EXT-X-ENDLIST" : "",
  ].join("\n");

interface MpdOptions {
  live?: boolean;
  /** Attributes of the root, for example the start of the stream. */
  attributes?: string;
  /** Replaces the segments of every representation. */
  template?: string;
  heights?: number[];
}

export const mpd = ({
  live = true,
  attributes = "",
  template = `<SegmentTemplate media="$RepresentationID$-$Number$.m4s" initialization="$RepresentationID$-init.mp4" timescale="1" startNumber="7"><SegmentTimeline><S t="0" d="2" r="4"/></SegmentTimeline></SegmentTemplate>`,
  heights = [720, 1080],
}: MpdOptions = {}) => `<?xml version="1.0"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="${live ? "dynamic" : "static"}" ${
  live
    ? `availabilityStartTime="2026-01-01T00:00:00Z" minimumUpdatePeriod="PT2S"`
    : `mediaPresentationDuration="PT10S"`
} ${attributes}>
  <Period id="1" start="PT0S">
    <AdaptationSet mimeType="audio/mp4" lang="es">
      ${template}
      <Representation id="audio" bandwidth="128000" codecs="mp4a.40.2"/>
    </AdaptationSet>
    <AdaptationSet mimeType="video/mp4">
      ${template}
      ${heights.map((height) => `<Representation id="v${height}" bandwidth="${height * 1000}" width="1280" height="${height}" codecs="avc1.4d401f"/>`).join("\n      ")}
    </AdaptationSet>
  </Period>
</MPD>`;
