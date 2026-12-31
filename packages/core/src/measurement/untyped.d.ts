// Neither library ships types. Only what this folder uses is declared, and as
// loosely as it deserves: the values come from the manifest of a site.

declare module "mpd-parser" {
  export interface MpdSegment {
    resolvedUri?: string;
    byterange?: { offset: number; length: number };
  }

  export interface MpdPlaylist {
    attributes: {
      NAME?: string;
      BANDWIDTH?: number;
      RESOLUTION?: { height?: number };
    };
    /** Per playlist, because the one of the whole manifest is always true. */
    endList: boolean;
    segments?: MpdSegment[];
  }

  export function parse(
    text: string,
    options: { manifestUri: string },
  ): { playlists?: MpdPlaylist[] };
}

declare module "mux.js" {
  interface MuxStream {
    pipe<T extends MuxStream>(destination: T): T;
    push(bytes: Uint8Array): void;
    flush(): void;
  }

  interface NalUnit {
    nalUnitType?: string;
    config?: { width: number; height: number };
  }

  interface NalUnitStream extends MuxStream {
    on(event: "data", listener: (unit: NalUnit) => void): void;
  }

  const muxjs: {
    mp2t: {
      TransportPacketStream: new () => MuxStream;
      TransportParseStream: new () => MuxStream;
      ElementaryStream: new () => MuxStream;
    };
    codecs: { h264: { H264Stream: new () => NalUnitStream } };
  };
  export default muxjs;
}
