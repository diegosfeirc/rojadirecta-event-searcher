/** Reads a height or a bandwidth. Undefined when it is zero or written wrong. */
export const toCount = (text: string | undefined): number | undefined =>
  text !== undefined && /^\d{1,15}$/.test(text) && Number(text) > 0
    ? Number(text)
    : undefined;
