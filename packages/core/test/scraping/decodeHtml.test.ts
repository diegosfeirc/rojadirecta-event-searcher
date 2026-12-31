import { expect, test } from "vitest";
import {
  decodeHtml,
  decodeMixedBytes,
  repairMojibake,
} from "../../src/scraping/decodeHtml.ts";

test("decodes documents that mix UTF-8 and raw ISO-8859-1 bytes", () => {
  const utf8Part = Buffer.from("Fútbol ", "utf8");
  const latin1Part = Buffer.from("España - Chequia", "latin1");
  const mixed = Buffer.concat([utf8Part, latin1Part]);

  expect(decodeMixedBytes(mixed)).toBe("Fútbol España - Chequia");
});

test("repairs double-encoded UTF-8 mojibake without corrupting valid accents", () => {
  expect(repairMojibake("FÃºtbol EsquÃ\u00ad España")).toBe(
    "Fútbol Esquí España",
  );
});

test("decodeHtml handles both mixed bytes and double-encoded UTF-8 together", () => {
  const mixed = Buffer.concat([
    Buffer.from("FÃºtbol ", "utf8"),
    Buffer.from("Espa\xf1a", "latin1"),
  ]);

  expect(decodeHtml(mixed)).toBe("Fútbol España");
});
