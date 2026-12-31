const utf8Strict = new TextDecoder("utf-8", { fatal: true });

/** What a page labelled ISO-8859-1 really uses: browsers decode it this way too. */
const windows1252 = new TextDecoder("windows-1252");

/** The byte of each character that Windows-1252 has where ISO-8859-1 has control codes, like `‰` for 0x89. */
const WINDOWS_1252_BYTES: ReadonlyMap<string, number> = new Map(
  Array.from({ length: 0x20 }, (_, index) => {
    const byte = 0x80 + index;
    return [windows1252.decode(Uint8Array.of(byte)), byte];
  }),
);

/**
 * UTF-8 sequences that were decoded one byte at a time. Only the lead bytes of
 * Latin letters (0xc2 and 0xc3) and of dashes and quotes (0xe2), because other
 * letters before a quote or a symbol are normal text.
 */
const MOJIBAKE = (() => {
  const next = `[\\u0080-\\u00bf${[...WINDOWS_1252_BYTES.keys()].join("")}]`;
  return new RegExp(`[\\u00c2\\u00c3]${next}|\\u00e2${next}{2}`, "g");
})();

/**
 * Decodes bytes that mix UTF-8 and Windows-1252 in the same document: valid
 * UTF-8 sequences are kept and any other byte is read as Windows-1252.
 */
export const decodeMixedBytes = (bytes: Uint8Array): string => {
  try {
    return utf8Strict.decode(bytes);
  } catch {
    // Fall through to sequence-by-sequence decoding.
  }
  const chunks: string[] = [];
  let index = 0;
  while (index < bytes.length) {
    const lead = bytes[index] ?? 0;
    if (lead < 0x80) {
      chunks.push(String.fromCharCode(lead));
      index += 1;
      continue;
    }
    const width = utf8SequenceWidth(lead);
    if (width > 1 && index + width <= bytes.length) {
      try {
        chunks.push(utf8Strict.decode(bytes.subarray(index, index + width)));
        index += width;
        continue;
      } catch {
        // Invalid sequence: treat the lead byte as Windows-1252.
      }
    }
    chunks.push(windows1252.decode(bytes.subarray(index, index + 1)));
    index += 1;
  }
  return chunks.join("");
};

const utf8SequenceWidth = (lead: number): number => {
  if ((lead & 0xe0) === 0xc0) return 2;
  if ((lead & 0xf0) === 0xe0) return 3;
  if ((lead & 0xf8) === 0xf0) return 4;
  return 1;
};

/**
 * Repairs double-encoded UTF-8 sequences ("FÃºtbol" -> "Fútbol") without
 * touching words that already hold valid Spanish accents.
 */
export const repairMojibake = (text: string): string =>
  text.replace(MOJIBAKE, (damaged) => {
    const bytes = Uint8Array.from(
      damaged,
      (char) => WINDOWS_1252_BYTES.get(char) ?? char.charCodeAt(0),
    );
    try {
      return utf8Strict.decode(bytes);
    } catch {
      return damaged; // It was not UTF-8, so it is what the site wrote.
    }
  });

/** Decodes raw HTML bytes handling both mixed UTF-8/Windows-1252 and double-encoded UTF-8. */
export const decodeHtml = (bytes: Uint8Array): string =>
  repairMojibake(decodeMixedBytes(bytes));
