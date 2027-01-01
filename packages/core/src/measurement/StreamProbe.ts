import type { Browser, BrowserContext, Frame, Page } from "playwright";
import {
  isBrowserGone,
  openTab,
  wasClosedMeanwhile,
  WINDOW_CLOSE_GRACE_MS,
} from "../chromium/tabs.ts";
import type { Stream } from "../domain/Stream.ts";
import { BrowserClosedError, describeFailure } from "../errors.ts";
import { withDeadline } from "../time/withDeadline.ts";
import { fetchInFrame, type FrameResponse } from "./fetchInFrame.ts";
import {
  isMissing,
  ManifestWatcher,
  type FoundManifest,
} from "./ManifestWatcher.ts";
import {
  MAX_MANIFEST_BYTES,
  parseManifest,
  type Manifest,
  type ManifestVariant,
  type MediaPlaylist,
  type Segment,
} from "./parseManifest.ts";
import { readVideoHeight } from "./readVideoHeight.ts";

// A server can fail once, and the player asks for its live playlist all the time.
// The limit matters: the requests of the probe itself are also seen as new ones.
const MAX_ATTEMPTS = 3;
/** One request that hangs must not use up the time of the others. */
const REQUEST_TIMEOUT_MS = 5_000;
// Most segments say their height at once, but some only after more than 1 MB.
const FIRST_BYTES = 256 * 1024;
const MAX_SEGMENT_BYTES = 4 * 1024 * 1024;

/** One quality that a manifest offers. */
export interface StreamVariant {
  /** In pixels. */
  height?: number;
  /** In bits per second. */
  bandwidth?: number;
}

type Verdict =
  | {
      /** It is on air: a segment of its video arrived. */
      status: "live";
      manifestUrl: string;
      /** Empty when the player uses a playlist without a master, which lists none. */
      variants: StreamVariant[];
      /** Height of the video in pixels, when it could be read. */
      quality?: number;
      /** Milliseconds from opening the stream until its first video segment arrived. */
      latencyMs: number;
    }
  | {
      /** It does not exist: its page, or every playlist of its player, says so. */
      status: "gone";
      reason: string;
    }
  | {
      /** Neither of the others could be proved, so the stream may work. */
      status: "unknown";
      reason: string;
    };

/** How one stream did. */
export type StreamMeasurement = {
  url: string;
  /** From the moment the stream got its turn. */
  durationMs: number;
} & Verdict;

export interface ProbeOptions {
  /** Limit for the whole measurement. */
  timeoutMs: number;
  userAgent: string;
  /** Ends the measurement at once, with the reason of this signal. */
  signal?: AbortSignal;
}

interface SegmentAnswer {
  segment: Segment;
  response: FrameResponse;
}

/**
 * Opens one stream in a context of its own and measures it without playing it:
 * it asks for a segment from the frame of the player, as the player would. It
 * serves a single measurement, and the caller must close it.
 */
export class StreamProbe {
  private readonly context: BrowserContext;
  private readonly page: Page;
  private readonly stream: Pick<Stream, "url" | "type">;
  private readonly options: ProbeOptions;
  private readonly watcher: ManifestWatcher;
  private readonly finished = Promise.withResolvers<Verdict>();
  /** Playlists that a known master lists: the master is measured, not them. */
  private readonly listed = new Set<string>();
  /** How many times each manifest was tried. */
  private readonly attempts = new Map<string, number>();
  private readonly trying = new Set<string>();
  private readonly repeated = new Set<string>();
  private readonly missing = new Set<string>();
  /** Set once a segment arrives, before its height is known. */
  private live: Extract<Verdict, { status: "live" }> | undefined;
  private lastFailure: string | undefined;
  private startedAt = 0;
  private closeTimer: NodeJS.Timeout | undefined;

  private readonly closePopup = (popup: Page) => {
    if (popup !== this.page) popup.close().catch(() => undefined);
  };
  private readonly onBrowserClosed = () =>
    this.finished.reject(new BrowserClosedError());
  // The pages of a closing browser close first: give it the time to follow.
  private readonly onPageClosed = () => {
    this.closeTimer = setTimeout(
      () => this.giveUp("the tab was closed"),
      WINDOW_CLOSE_GRACE_MS,
    );
  };
  private readonly onCrash = () => this.giveUp("the tab crashed");

  private constructor(
    context: BrowserContext,
    page: Page,
    stream: Pick<Stream, "url" | "type">,
    options: ProbeOptions,
  ) {
    this.context = context;
    this.page = page;
    this.stream = stream;
    this.options = options;
    this.watcher = new ManifestWatcher(page, {
      onFound: (found) => void this.examine(found),
      onMissing: (url, frame) => void this.askAgain(url, frame),
    });
  }

  /** @throws BrowserClosedError */
  static async open(
    browser: Browser,
    stream: Pick<Stream, "url" | "type">,
    options: ProbeOptions,
  ): Promise<StreamProbe> {
    let context;
    try {
      context = await browser.newContext({
        userAgent: options.userAgent,
        // Playwright does not see the requests that a service worker answers.
        serviceWorkers: "block",
        acceptDownloads: false,
      });
    } catch (error) {
      throw new BrowserClosedError({ cause: error });
    }
    try {
      return new StreamProbe(context, await openTab(context), stream, options);
    } catch (error) {
      await context.close().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Whatever the site does ends in a measurement. It only rejects with the
   * reason of `signal`, or when the browser closes.
   * @throws BrowserClosedError
   */
  async measure(): Promise<StreamMeasurement> {
    this.startedAt = performance.now();
    const verdict = await this.findVerdict();
    return {
      url: this.stream.url,
      durationMs: Math.round(this.elapsed()),
      ...verdict,
    };
  }

  async close(): Promise<void> {
    await this.context.close().catch(() => undefined); // the browser is gone
  }

  private async findVerdict(): Promise<Verdict> {
    const { timeoutMs, signal } = this.options;
    const timeUp = new Error("time is up");
    try {
      return await withDeadline(() => this.search(), {
        timeoutMs,
        timeoutError: () => timeUp,
        signal,
      });
    } catch (error) {
      if (error !== timeUp) throw error;
      return this.concludeWithoutTime();
    } finally {
      this.dispose();
    }
  }

  private search(): Promise<Verdict> {
    this.context.once("close", this.onBrowserClosed);
    this.context.on("page", this.closePopup);
    this.page.once("close", this.onPageClosed);
    this.page.once("crash", this.onCrash);
    // A close that already happened would never reach the listeners.
    if (isBrowserGone(this.context)) this.onBrowserClosed();
    else if (this.stream.type === "iframe") void this.openPage();
    else void this.openManifest();
    return this.finished.promise;
  }

  /** Ends the measurement: no timer and no listener stays behind. */
  private dispose() {
    clearTimeout(this.closeTimer);
    this.watcher.stop();
    this.context.off("close", this.onBrowserClosed);
    this.context.off("page", this.closePopup);
    this.page.off("close", this.onPageClosed);
    this.page.off("crash", this.onCrash);
  }

  private async openPage(): Promise<void> {
    this.watcher.start();
    try {
      const response = await this.page.goto(this.stream.url, {
        waitUntil: "commit",
        timeout: 0,
      });
      const status = response?.status() ?? 200;
      if (isMissing(status)) {
        this.finished.resolve({
          status: "gone",
          reason: `the page answered ${status}`,
        });
      } else if (status >= 400) {
        this.giveUp(`the page answered ${status}`);
      }
    } catch (error) {
      // When the browser is closing, its own listener ends the measurement.
      if (await wasClosedMeanwhile(this.context, this.page)) return;
      this.giveUp(describeFailure(error));
    }
  }

  /** The stream is the manifest itself, so an empty tab asks for it. */
  private async openManifest(): Promise<void> {
    const { url } = this.stream;
    const frame = this.page.mainFrame();
    try {
      let response = await this.fetchPlaylist(frame, url);
      if (isMissing(response.status)) {
        response = await this.fetchPlaylist(frame, url);
      }
      if (isMissing(response.status)) {
        this.finished.resolve({
          status: "gone",
          reason: `the playlist answered ${response.status}`,
        });
        return;
      }
      const manifest = readManifest(response);
      await this.examine({ url, manifest, frame });
    } catch (error) {
      this.lastFailure = describeFailure(error);
    }
    // When the browser is closing, its own listener ends the measurement.
    if (await wasClosedMeanwhile(this.context, this.page)) return;
    // Nothing else can appear in an empty tab.
    this.giveUp(this.lastFailure ?? "the playlist has no video");
  }

  /** Measures a manifest that the player asked for. Never rejects. */
  private async examine({ url, manifest, frame }: FoundManifest) {
    manifest.playlistUrls.forEach((listed) => this.listed.add(listed));
    const attempts = this.attempts.get(url) ?? 0;
    if (
      this.trying.has(url) ||
      attempts >= MAX_ATTEMPTS ||
      this.listed.has(url)
    ) {
      return;
    }
    if (manifest.variants.length === 0) return;
    // Video ads are playlists too, but they end: the live one comes after them.
    if (manifest.variants.every(({ playlist }) => playlist?.ended)) {
      this.lastFailure = ENDED;
      return;
    }
    // A playlist without segments may have them the next time it is asked for.
    if (isEmpty(manifest)) return;
    this.attempts.set(url, attempts + 1);
    this.trying.add(url);

    for (const variant of fromBestToWorst(manifest.variants)) {
      try {
        const answer = await this.fetchVideo(frame, variant);
        // Its master may have arrived meanwhile, and knows more about it.
        if (this.live || this.listed.has(url)) return;
        await this.finishLive(url, manifest, variant, frame, answer);
        return;
      } catch (error) {
        this.lastFailure = describeFailure(error);
      }
    }
    this.trying.delete(url);
  }

  private async finishLive(
    manifestUrl: string,
    { kind, variants }: Manifest,
    { height }: ManifestVariant,
    frame: Frame,
    { segment, response }: SegmentAnswer,
  ): Promise<void> {
    this.live = {
      status: "live",
      manifestUrl,
      variants:
        kind === "media"
          ? []
          : variants.map(({ height, bandwidth }) => ({ height, bandwidth })),
      quality: height,
      latencyMs: this.latencyOf(response),
    };
    this.watcher.stop();
    this.live.quality ??= await this.readHeight(frame, segment, response);
    this.finished.resolve(this.live);
  }

  /** The first bytes of a recent segment. Rejects when none arrives. */
  private async fetchVideo(
    frame: Frame,
    variant: ManifestVariant,
  ): Promise<SegmentAnswer> {
    const playlist =
      variant.playlist ?? (await this.fetchVariant(frame, variant));
    // Players start a few segments behind the newest one.
    let segment = pickSegment(playlist, -3);
    let response = await this.fetchSegment(frame, segment, FIRST_BYTES);
    if (isMissing(response.status)) {
      // It may have expired since the playlist was read.
      segment = pickSegment(await this.fetchVariant(frame, variant), -1);
      response = await this.fetchSegment(frame, segment, FIRST_BYTES);
    }
    if (!isOk(response.status)) {
      throw new Error(`a segment answered ${response.status}`);
    }
    if (response.bytes.length === 0) throw new Error("a segment came empty");
    if (isWebPage(response.bytes)) throw new Error("a segment is a web page");
    return { segment, response };
  }

  private async fetchVariant(
    frame: Frame,
    { id, playlistUrl }: ManifestVariant,
  ): Promise<MediaPlaylist> {
    const manifest = readManifest(await this.fetchPlaylist(frame, playlistUrl));
    const playlist = manifest.variants.find(
      (variant) => variant.id === id,
    )?.playlist;
    if (!playlist) throw new Error("a playlist lost its segments");
    return playlist;
  }

  /** Undefined when neither the first bytes nor many more say it. */
  private async readHeight(
    frame: Frame,
    segment: Segment,
    { bytes, truncated }: FrameResponse,
  ): Promise<number | undefined> {
    const height = readVideoHeight(bytes);
    if (height !== undefined || !truncated) return height;
    try {
      const more = await this.fetchSegment(frame, segment, MAX_SEGMENT_BYTES);
      return isOk(more.status) ? readVideoHeight(more.bytes) : undefined;
    } catch {
      return undefined; // the stream is live all the same
    }
  }

  /**
   * Repeats a request that answered 404 or 410, once. Some servers fail the
   * first time, and a stream that works must not be taken for a dead one.
   */
  private async askAgain(url: string, frame: Frame): Promise<void> {
    if (this.repeated.has(url)) return;
    this.repeated.add(url);
    try {
      const { status } = await this.fetchPlaylist(frame, url);
      if (isMissing(status)) this.missing.add(url);
      this.lastFailure = `a playlist answered ${status}`;
    } catch (error) {
      this.lastFailure = describeFailure(error);
    }
  }

  private concludeWithoutTime(): Verdict {
    if (this.live) return this.live;
    const { requestedUrls, sawOnlyMissing } = this.watcher;
    if (
      sawOnlyMissing &&
      [...requestedUrls].every((url) => this.missing.has(url))
    ) {
      return {
        status: "gone",
        reason: "every playlist of the player answered 404 or 410",
      };
    }
    return {
      status: "unknown",
      reason:
        this.lastFailure ?? `no playlist within ${this.options.timeoutMs} ms`,
    };
  }

  private giveUp(reason: string) {
    this.finished.resolve(this.live ?? { status: "unknown", reason });
  }

  private fetchPlaylist(frame: Frame, url: string): Promise<FrameResponse> {
    return fetchInFrame(frame, url, {
      maxBytes: MAX_MANIFEST_BYTES,
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
  }

  private fetchSegment(
    frame: Frame,
    { url, range }: Segment,
    maxBytes: number,
  ): Promise<FrameResponse> {
    return fetchInFrame(frame, url, {
      maxBytes,
      timeoutMs: REQUEST_TIMEOUT_MS,
      range,
    });
  }

  private latencyOf({ firstByteAgoMs = 0 }: FrameResponse): number {
    const elapsed = this.elapsed();
    const latency = Math.round(elapsed - firstByteAgoMs);
    // The page tells when the bytes came, so the result may make no sense.
    return latency >= 0 && latency <= elapsed ? latency : Math.round(elapsed);
  }

  private elapsed(): number {
    return performance.now() - this.startedAt;
  }
}

const ENDED = "the playlist has ended";

const isOk = (status: number): boolean => status >= 200 && status < 300;

/**
 * Some sites answer 200 with an error page. Only the bytes tell, because others
 * serve good segments as `text/html`.
 */
const isWebPage = (bytes: Uint8Array): boolean =>
  /^\s*<(?:!doctype|!--|html|\?xml)/i.test(
    new TextDecoder().decode(bytes.subarray(0, 256)),
  );

/** @throws Error when the response is not a whole manifest */
const readManifest = ({
  url,
  status,
  bytes,
  truncated,
}: FrameResponse): Manifest => {
  if (!isOk(status)) throw new Error(`a playlist answered ${status}`);
  // The end of a playlist tells whether it is live.
  if (truncated) throw new Error("a playlist did not arrive whole");
  const manifest = parseManifest(new TextDecoder().decode(bytes), url);
  if (!manifest) throw new Error("a playlist could not be read");
  return manifest;
};

/** @throws Error when the playlist is not live, or has no segments yet */
const pickSegment = (
  { ended, segments }: MediaPlaylist,
  position: number,
): Segment => {
  if (ended) throw new Error(ENDED);
  const segment = segments.at(position) ?? segments[0];
  if (!segment) throw new Error("a playlist has no segments");
  return segment;
};

const isEmpty = ({ variants }: Manifest): boolean =>
  variants.every(({ playlist }) => playlist?.segments.length === 0);

/** A variant that does not say its quality goes last. */
const fromBestToWorst = (variants: ManifestVariant[]): ManifestVariant[] =>
  [...variants].sort(
    (a, b) =>
      (b.height ?? 0) - (a.height ?? 0) ||
      (b.bandwidth ?? 0) - (a.bandwidth ?? 0),
  );
