/** What most servers accept. */
export const MAX_URL_LENGTH = 8_000;

/** The absolute URL of what a manifest names, if it is on the web. */
export const resolveUrl = (
  uri: string | undefined,
  base: string,
): string | undefined => {
  // Each address of a manifest copies the base, which a site can also choose.
  if (!uri || Math.max(uri.length, base.length) > MAX_URL_LENGTH) {
    return undefined;
  }
  const url = URL.parse(uri, base);
  return url !== null && ["http:", "https:"].includes(url.protocol)
    ? url.href
    : undefined;
};
