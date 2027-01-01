import { z } from "zod";
import { STREAM_ATTEMPT_TIMEOUT_MS } from "./streams/StreamTab.ts";
import { PLAY_TIMEOUT_MS } from "./playback/StreamPlayer.ts";
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_TIMEOUT_MS,
} from "./aggregator/SourceAggregator.ts";
import { ConfigError } from "./errors.ts";

/** Sources that exist. A new source is added here when its provider is. */
export const KNOWN_SOURCES = [
  "rojadirecta",
  "stream2watch",
  "rusticotv",
  "futbolparatodostv",
  "futbolparapobres",
  "tarjetarojatv",
  "batmanstream",
  "tiroalpalo",
] as const;

export type SourceName = (typeof KNOWN_SOURCES)[number];

/** Largest delay that setTimeout accepts. */
const MAX_TIMER_MS = 2_147_483_647;

// Zod's own messages ("expected number, received NaN") do not tell which
// value to write in .env, so every rule has its sentence.
const WHOLE_NUMBER = "must be a whole number, 1 or more";
const HTTPS_URL = "must be an https URL, like https://1.1.1.1/dns-query";
const HTTP_URLS =
  "must list http or https URLs, separated by commas, without repeating any";
const MILLISECONDS = `must be a whole number of milliseconds, from 1 to ${String(MAX_TIMER_MS)}`;

/** A blank variable is the same as a missing one: it takes the default. */
const unsetWhenBlank = (value: unknown) =>
  typeof value === "string" ? value.trim() || undefined : value;

const setting = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess(unsetWhenBlank, schema);

/** Digits only: `Number` alone would also take "1e3", "0x10" and "Infinity". */
const wholeNumber = (message: string, max = Number.MAX_SAFE_INTEGER) =>
  z
    .string(message)
    .regex(/^\d+$/, message)
    .transform(Number)
    .pipe(z.number(message).int(message).min(1, message).max(max, message));

const SOURCES_RULE = `must list known sources (${KNOWN_SOURCES.join(", ")}), separated by commas, without repeating any`;

const sourceList = z
  .string()
  .transform((value) => value.split(",").map((id) => id.trim()))
  .pipe(
    z
      .array(z.enum(KNOWN_SOURCES, SOURCES_RULE), SOURCES_RULE)
      .refine((ids) => new Set(ids).size === ids.length, SOURCES_RULE),
  )
  .default(["rojadirecta"]);

const httpUrl = z.url(HTTP_URLS).regex(/^https?:\/\/[^\s]+$/i, HTTP_URLS);

const urlList = (defaults: readonly [string, ...string[]]) =>
  z
    .string()
    .transform((value) => value.split(",").map((url) => url.trim()))
    .pipe(
      z
        .array(httpUrl, HTTP_URLS)
        .min(1, HTTP_URLS)
        .refine((urls) => new Set(urls).size === urls.length, HTTP_URLS),
    )
    .default([...defaults]);

export const DEFAULT_SOURCE_URLS: Record<
  SourceName,
  readonly [string, ...string[]]
> = {
  rojadirecta: ["https://lrojadirecta.com/"],
  stream2watch: ["https://api.ppv.st/api/streams", "https://stream2watch.sbs/"],
  rusticotv: ["https://rusticotv.st/"],
  futbolparatodostv: ["https://futbolparatodostv.la"],
  futbolparapobres: [
    "https://www.futbolparapobres.com/2026/10/agenda-deportiva_01115862884.html",
  ],
  tarjetarojatv: ["https://www.tarjetarojatv.bid/"],
  batmanstream: ["https://batmanstream.buzz/"],
  tiroalpalo: ["https://tiroalpaloffic.net/directo"],
};

/** The variables of .env, by name. Key order is the order of the problems. */
export const environmentSchema = z.object({
  BROWSER_HEADLESS: setting(
    z
      .stringbool({
        truthy: ["true"],
        falsy: ["false"],
        error: "must be true or false",
      })
      .default(false),
  ),
  DOH_RESOLVER: setting(
    z
      .url(HTTPS_URL)
      // Alone, z.url() accepts "https:1.1.1.1" and two URLs split by a space.
      // Braces only as the `{?dns}` that ends some templates: Chromium ignores
      // a template that is not well formed, and the names then fail to resolve.
      .regex(/^https:\/\/[^\s{}]+(?:\{\?dns\})?$/, HTTPS_URL)
      .optional(),
  ),
  MINIMUM_QUALITY: setting(wholeNumber(WHOLE_NUMBER).default(720)),
  LINK_TIMEOUT_MS: setting(
    wholeNumber(MILLISECONDS, MAX_TIMER_MS).default(STREAM_ATTEMPT_TIMEOUT_MS),
  ),
  PLAY_TIMEOUT_MS: setting(
    wholeNumber(MILLISECONDS, MAX_TIMER_MS).default(PLAY_TIMEOUT_MS),
  ),
  SOURCES: setting(sourceList),
  SOURCE_TIMEOUT_MS: setting(
    wholeNumber(MILLISECONDS, MAX_TIMER_MS).default(DEFAULT_TIMEOUT_MS),
  ),
  SOURCE_CONCURRENCY: setting(
    wholeNumber(WHOLE_NUMBER).default(DEFAULT_CONCURRENCY),
  ),
  ROJADIRECTA_URLS: setting(urlList(DEFAULT_SOURCE_URLS.rojadirecta)),
  STREAM2WATCH_URLS: setting(urlList(DEFAULT_SOURCE_URLS.stream2watch)),
  RUSTICOTV_URLS: setting(urlList(DEFAULT_SOURCE_URLS.rusticotv)),
  FUTBOLPARATODOSTV_URLS: setting(
    urlList(DEFAULT_SOURCE_URLS.futbolparatodostv),
  ),
  FUTBOLPARAPOBRES_URLS: setting(urlList(DEFAULT_SOURCE_URLS.futbolparapobres)),
  TARJETAROJATV_URLS: setting(urlList(DEFAULT_SOURCE_URLS.tarjetarojatv)),
  BATMANSTREAM_URLS: setting(urlList(DEFAULT_SOURCE_URLS.batmanstream)),
  TIROALPALO_URLS: setting(urlList(DEFAULT_SOURCE_URLS.tiroalpalo)),
});

export interface Config {
  /** Run the browser without a window. */
  headless: boolean;
  /** DNS over HTTPS resolver for the browser. Without one, the system DNS. */
  dohResolver: string | undefined;
  minimumQuality: number;
  /** Limit for each link while looking for a video. */
  linkTimeoutMs: number;
  /** Limit for the video to start playing. */
  playTimeoutMs: number;
  /** Enabled sources, in order of priority. */
  sources: readonly SourceName[];
  /** Limit for each query to a source. */
  sourceTimeoutMs: number;
  /** How many queries to the sources run at once. */
  sourceConcurrency: number;
  /** Configured URLs per source, tried in order as fallbacks. */
  sourceUrls: Record<SourceName, readonly string[]>;
}

/**
 * Reads the configuration from an environment. It never touches process.env:
 * the entry points pass it in, and everything below receives plain parameters.
 * @throws ConfigError with one problem per invalid variable
 */
export const loadConfig = (environment: NodeJS.ProcessEnv): Config => {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = new Map<string, string>();
    for (const { path, message } of result.error.issues) {
      const name = String(path[0]);
      if (!problems.has(name)) problems.set(name, `${name}: ${message}`);
    }
    throw new ConfigError([...problems.values()]);
  }
  const values = result.data;
  return {
    headless: values.BROWSER_HEADLESS,
    dohResolver: values.DOH_RESOLVER,
    minimumQuality: values.MINIMUM_QUALITY,
    linkTimeoutMs: values.LINK_TIMEOUT_MS,
    playTimeoutMs: values.PLAY_TIMEOUT_MS,
    sources: values.SOURCES,
    sourceTimeoutMs: values.SOURCE_TIMEOUT_MS,
    sourceConcurrency: values.SOURCE_CONCURRENCY,
    sourceUrls: {
      rojadirecta: values.ROJADIRECTA_URLS,
      stream2watch: values.STREAM2WATCH_URLS,
      rusticotv: values.RUSTICOTV_URLS,
      futbolparatodostv: values.FUTBOLPARATODOSTV_URLS,
      futbolparapobres: values.FUTBOLPARAPOBRES_URLS,
      tarjetarojatv: values.TARJETAROJATV_URLS,
      batmanstream: values.BATMANSTREAM_URLS,
      tiroalpalo: values.TIROALPALO_URLS,
    },
  };
};
