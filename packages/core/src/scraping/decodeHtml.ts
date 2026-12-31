const utf8Strict = new TextDecoder("utf-8", { fatal: true });

// Typical UTF-8 lead bytes for Spanish/European Latin-1 characters when
// re-encoded as UTF-8 ("Ã" = 0xc3, "Â" = 0xc2).
const MOJIBAKE_PATTERN = /[\u00c2\u00c3][\u0080-\u00bf]/;

/**
 * Decodes bytes that mix UTF-8 and ISO-8859-1 in the same document: valid
 * UTF-8 sequences are kept as UTF-8 and invalid bytes fall back to Latin-1.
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
        // Invalid sequence: treat the lead byte as ISO-8859-1.
      }
    }
    chunks.push(String.fromCharCode(lead));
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
export const repairMojibake = (text: string): string => {
  if (!MOJIBAKE_PATTERN.test(text)) return text;
  return text.replace(/[^\s<>"']+/g, (token) => {
    if (!MOJIBAKE_PATTERN.test(token)) return token;
    const bytes = new Uint8Array(token.length);
    for (let i = 0; i < token.length; i += 1) {
      const code = token.charCodeAt(i);
      if (code > 0xff) return token;
      bytes[i] = code;
    }
    try {
      return utf8Strict.decode(bytes);
    } catch {
      return token;
    }
  });
};

/** Decodes raw HTML bytes handling both mixed UTF-8/Latin-1 and double-encoded UTF-8. */
export const decodeHtml = (bytes: Uint8Array): string =>
  repairMojibake(decodeMixedBytes(bytes));
