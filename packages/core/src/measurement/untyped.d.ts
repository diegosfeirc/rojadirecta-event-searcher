// mux.js ships no types. Only what this folder uses is declared.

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
