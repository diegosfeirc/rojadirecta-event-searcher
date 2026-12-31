/** Resolves an HTTP(S) URL against a page URL, ignoring non-http(s) schemes. */
export const resolveHttpUrl = (
  href: string | undefined,
  baseUrl: string,
): string | undefined => {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed || trimmed === "#") return undefined;
  try {
    const resolved = new URL(trimmed, baseUrl);
    return resolved.protocol === "http:" || resolved.protocol === "https:"
      ? resolved.toString()
      : undefined;
  } catch {
    return undefined; // Not a URL: the event stays, without this link.
  }
};
