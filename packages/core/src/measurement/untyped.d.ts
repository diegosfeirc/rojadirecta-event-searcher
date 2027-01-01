// mux.js ships no types. Only what this folder uses is declared.

declare module "mux.js" {
  interface MuxStream<Input, Output> {
    on(event: "data", listener: (data: Output) => void): void;
    pipe<Next>(destination: MuxStream<Output, Next>): MuxStream<Output, Next>;
    push(data: Input): void;
    flush(): void;
  }

  /** A part of the video or the audio. Some parts only describe the tracks. */
  interface ElementaryPart {
    type: string;
    data?: Uint8Array;
  }

  interface NalUnit {
    /** Only in a sequence parameter set. */
    config?: { width: number; height: number };
  }

  const muxjs: {
    mp2t: {
      TransportPacketStream: new () => MuxStream<Uint8Array, Uint8Array>;
      TransportParseStream: new () => MuxStream<Uint8Array, unknown>;
      ElementaryStream: new () => MuxStream<unknown, ElementaryPart>;
    };
    codecs: {
      h264: { H264Stream: new () => MuxStream<ElementaryPart, NalUnit> };
    };
  };
  export default muxjs;
}
