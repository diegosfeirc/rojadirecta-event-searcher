/** One link that was tried and rejected while looking for a stream. */
export interface StreamAttempt {
  url: string;
  reason: string;
}

/** Base class: every failure the scraper expects, as opposed to a bug. */
export class ScraperError extends Error {
  override name = "ScraperError";
}

/**
 * The environment does not hold a valid configuration. It lists the problems,
 * one per variable, and never the values: some will be secrets.
 */
export class ConfigError extends ScraperError {
  override name = "ConfigError";
  readonly problems: readonly string[];

  constructor(problems: readonly string[], options?: ErrorOptions) {
    super(
      "The configuration is not valid. Check .env against .env.example.",
      options,
    );
    this.problems = problems;
  }
}

export class BrowserLaunchError extends ScraperError {
  override name = "BrowserLaunchError";
}

/** The user closed the window or the browser before a stream was found. */
export class BrowserClosedError extends ScraperError {
  override name = "BrowserClosedError";

  constructor(options?: ErrorOptions) {
    super("The browser was closed before a stream was found.", options);
  }
}

export class SourceUnavailableError extends ScraperError {
  override name = "SourceUnavailableError";
  readonly url: string;

  constructor(
    url: string,
    reason: string,
    options?: ErrorOptions & { sourceName?: string },
  ) {
    super(
      `${options?.sourceName ?? "Rojadirecta"} is unavailable at ${url}: ${reason}`,
      options,
    );
    this.url = url;
  }
}

/** A source was still working when its time ran out. */
export class SourceTimeoutError extends ScraperError {
  override name = "SourceTimeoutError";
  readonly sourceId: string;
  readonly timeoutMs: number;

  constructor(sourceId: string, timeoutMs: number, options?: ErrorOptions) {
    super(
      `Source "${sourceId}" did not answer within ${timeoutMs} ms.`,
      options,
    );
    this.sourceId = sourceId;
    this.timeoutMs = timeoutMs;
  }
}

export class EventNotFoundError extends ScraperError {
  override name = "EventNotFoundError";
  readonly eventName: string;

  constructor(eventName: string) {
    super(`No event matches "${eventName}".`);
    this.eventName = eventName;
  }
}

export class StreamNotFoundError extends ScraperError {
  override name = "StreamNotFoundError";
  readonly eventName: string;
  readonly minimumQuality: number;
  readonly attempts: readonly StreamAttempt[];

  constructor(
    eventName: string,
    minimumQuality: number,
    attempts: readonly StreamAttempt[],
  ) {
    super(
      `No link of "${eventName}" served a ${minimumQuality}p video (${attempts.length} tried).`,
    );
    this.eventName = eventName;
    this.minimumQuality = minimumQuality;
    this.attempts = attempts;
  }
}

export class PlaybackError extends ScraperError {
  override name = "PlaybackError";
}

/** First line of an error message: Playwright appends a multi-line call log. */
export const describeFailure = (error: unknown): string =>
  error instanceof Error
    ? (error.message.split("\n")[0] ?? error.message)
    : "unknown error";
