/**
 * Non-ISO 639-1 language codes seen on sports sites (SCRUM-18).
 * Anything not listed and not two lowercase ASCII letters is omitted.
 */
const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  cz: "cs", // Czech
  du: "nl", // Dutch
  cr: "hr", // Croatian
  gr: "el", // Greek
  jp: "ja", // Japanese
  se: "sv", // Swedish
  dk: "da", // Danish
  sp: "es", // Spanish
  br: "pt", // Brazilian Portuguese
  mx: "es", // Mexican Spanish
};

const ISO_639_1 = /^[a-z]{2}$/;

/** `fallback: "none"` gives nothing for a code that is no language, like `hd`. */
const languageNames = new Intl.DisplayNames("en", {
  type: "language",
  fallback: "none",
});

/**
 * Translates known non-ISO codes to ISO 639-1, or returns `undefined` if
 * invalid. The region is dropped: `en-ca` is `en`.
 */
export const normalizeLanguage = (
  raw: string | undefined,
): string | undefined => {
  if (!raw) return undefined;
  const [code = ""] = raw.trim().toLowerCase().split(/[-_]/);
  const mapped = LANGUAGE_ALIASES[code] ?? code;
  return ISO_639_1.test(mapped) && languageNames.of(mapped)
    ? mapped
    : undefined;
};
