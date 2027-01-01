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
  private sawMissing = false;
  private sawAnother = false;
  private stopped = false;

  private readonly onRequest = (request: Request) => {
    const url = firstUrl(request);
    if (hasPath(url, MANIFEST_PATH)) this.requested.add(url);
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
   * Whether a manifest answered 404 or 410 and none answered anything else,
   * not even the same one when it was asked for again.
   */
  get sawOnlyMissing(): boolean {
    return this.sawMissing && !this.sawAnother;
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
    const url = firstUrl(request);
    const frame = response.frame();
    const isDeclared = declaresManifest(response);
    const status = response.status();
    if (status >= 300 && status < 400) return; // the answer comes after it
    if (isDeclared && isMissing(status)) {
      this.sawMissing = true;
      this.requested.add(url);
      this.listener.onMissing(url, frame);
      return;
    }
    if (isDeclared) this.sawAnother = true;
    if (!response.ok() || !(isDeclared || mayBeManifest(response))) return;

    if (declaredBytes(response) > MAX_MANIFEST_BYTES) return;
    const body = await response.body();
    if (body.length > MAX_MANIFEST_BYTES) return;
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
