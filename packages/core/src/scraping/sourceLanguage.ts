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

/** Translates known non-ISO codes to ISO 639-1, or returns `undefined` if invalid. */
export const normalizeLanguage = (
  raw: string | undefined,
): string | undefined => {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  const mapped = LANGUAGE_ALIASES[cleaned] ?? cleaned;
  return ISO_639_1.test(mapped) ? mapped : undefined;
};
