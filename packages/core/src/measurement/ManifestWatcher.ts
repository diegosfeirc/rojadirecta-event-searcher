import type { Frame, Page, Request, Response } from "playwright";
import {
  MAX_MANIFEST_BYTES,
  parseManifest,
  type Manifest,
} from "./parseManifest.ts";

/** A response bigger than this is not a playlist, unless it says it is one. */
const MAX_UNDECLARED_BYTES = 1024 * 1024;

const MANIFEST_PATH = /\.(?:m3u8|mpd)$/i;
const MANIFEST_TYPE = /mpegurl|dash\+xml/i;
const SEGMENT_PATH = /\.(?:ts|m4s|mp4|m4v|m4a|aac)$/i;
const PLAYER_REQUESTS = new Set(["xhr", "fetch", "media"]);

export interface FoundManifest {
  /** As the player asked for it, before any redirect. */
  url: string;
  manifest: Manifest;
  /** The frame that asked for it, which is the only one sure to get it again. */
  frame: Frame;
}

export interface ManifestListener {
  /** A live playlist is found again each time the player refreshes it. */
  onFound: (found: FoundManifest) => void;
  /** A manifest answered 404 or 410. */
  onMissing: (url: string, frame: Frame) => void;
}

/** Whether a status says that something does not exist, not that it is forbidden or broken. */
export const isMissing = (status: number): boolean =>
  status === 404 || status === 410;

/**
 * Reads the responses of a page and all its iframes, looking for the manifests
 * that its player asks for. Each response is read on its own, so one that never
 * ends does not hide the others.
 */
export class ManifestWatcher {
  private readonly page: Page;
  private readonly listener: ManifestListener;
  private readonly requested = new Set<string>();
  private sawAnother = false;
  private sawMedia = false;
  /** Frames where a manifest answered 404 or 410. */
  private readonly missingIn = new Set<Frame>();
  /** Requests of players that could be for a playlist, and did not say it is missing. */
  private readonly doubts = new Map<Request, Frame>();
  private stopped = false;

  private readonly onRequest = (request: Request) => {
    const url = firstUrl(request);
    if (hasPath(url, MANIFEST_PATH)) this.requested.add(url);
    else if (["xhr", "fetch"].includes(request.resourceType())) {
      const frame = frameOf(request);
      if (frame) this.doubts.set(request, frame);
    }
  };
  private readonly onResponse = (response: Response) => {
    this.read(response).catch(() => undefined); // its frame or the page is gone
  };

  constructor(page: Page, listener: ManifestListener) {
    this.page = page;
    this.listener = listener;
  }

  /** Every manifest asked for, including the ones that were not answered. */
  get requestedUrls(): ReadonlySet<string> {
    return this.requested;
  }

  /**
   * Whether the manifests that answered are all missing, and nothing hints that
   * the player uses something else: a video that did arrive, or a request that
   * failed or is still waiting. Of those requests, only the ones of a frame with
   * a missing manifest count, because the iframes of ads fail all the time.
   */
  get sawOnlyMissing(): boolean {
    return (
      this.missingIn.size > 0 &&
      !this.sawAnother &&
      !this.sawMedia &&
      ![...this.doubts.values()].some((frame) => this.missingIn.has(frame))
    );
  }

  start(): void {
    this.page.on("request", this.onRequest);
    this.page.on("response", this.onResponse);
  }

  stop(): void {
    this.stopped = true;
    this.page.off("request", this.onRequest);
    this.page.off("response", this.onResponse);
  }

  private async read(response: Response): Promise<void> {
    const request = response.request();
    const status = response.status();
    const isRedirect = status >= 300 && status < 400;
    const isDeclared = declaresManifest(response);
    const isCandidate = isDeclared || mayBeManifest(response);
    // What follows a redirect is another request, with its own doubt.
    if (isRedirect || isMissing(status) || !isCandidate) {
      this.doubts.delete(request);
    }
    if (isRedirect) return;
    if (request.resourceType() === "media" && response.ok()) {
      this.sawMedia = true;
    }

    const url = firstUrl(request);
    const frame = response.frame();
    if (isDeclared && isMissing(status)) {
      this.missingIn.add(frame);
      this.requested.add(url);
      this.listener.onMissing(url, frame);
      return;
    }
    if (isDeclared) this.sawAnother = true;
    if (!response.ok() || !isCandidate) return;

    if (declaredBytes(response) > MAX_MANIFEST_BYTES) return;
    const body = await response.body();
    if (body.length > MAX_MANIFEST_BYTES) return; // it may be a playlist
    this.doubts.delete(request); // what it says decides from here on
    const manifest = parseManifest(body.toString("utf8"), response.url());
    if (!manifest || this.stopped) return;
    this.sawAnother = true;
    this.requested.add(url);
    this.listener.onFound({ url, manifest, frame });
  }
}

const declaresManifest = (response: Response): boolean =>
  hasPath(response.url(), MANIFEST_PATH) ||
  MANIFEST_TYPE.test(contentType(response));

/** Some sites serve their playlists as plain text, without an extension. */
const mayBeManifest = (response: Response): boolean => {
  const type = contentType(response);
  return (
    PLAYER_REQUESTS.has(response.request().resourceType()) &&
    (type === "" || type.startsWith("text/")) &&
    !hasPath(response.url(), SEGMENT_PATH) &&
    declaredBytes(response) <= MAX_UNDECLARED_BYTES
  );
};

/** Zero when the response does not say it. */
const declaredBytes = (response: Response): number =>
  Number(response.headers()["content-length"] ?? 0) || 0;

const contentType = (response: Response): string =>
  response.headers()["content-type"] ?? "";

const hasPath = (url: string, pattern: RegExp): boolean =>
  pattern.test(URL.parse(url)?.pathname ?? "");

/** Undefined for a request that no frame made. */
const frameOf = (request: Request): Frame | undefined => {
  try {
    return request.frame();
  } catch {
    return undefined;
  }
};

/** The URL before any redirect. */
const firstUrl = (request: Request): string => {
  let first = request;
  for (
    let previous = first.redirectedFrom();
    previous;
    previous = first.redirectedFrom()
  ) {
    first = previous;
  }
  return first.url();
};
