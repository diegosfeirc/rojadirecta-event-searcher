import { decodeHtml } from "./decodeHtml.ts";
import type { PageResponse } from "./fetchWithFallback.ts";

/**
 * The JSON object of a response, or `undefined` when it is a web page. It looks
 * at the text, because some sites serve their JSON with another content type.
 * @throws SyntaxError when the object is cut or malformed
 */
export const readJson = ({ body }: PageResponse): unknown => {
  const text = decodeHtml(body);
  return text.trimStart().startsWith("{") ? JSON.parse(text) : undefined;
};
