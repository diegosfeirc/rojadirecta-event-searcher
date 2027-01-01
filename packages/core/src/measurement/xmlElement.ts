import { XMLParser } from "fast-xml-parser";

/** Its attributes start with @, and its children are in lists by their name. */
export type XmlElement = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false,
  alwaysCreateTextNode: true,
  isArray: (_name, _path, _isLeaf, isAttribute) => !isAttribute,
});

/** @throws Error when the text cannot be read, or nests or expands too much */
export const parseXml = (text: string): XmlElement =>
  parser.parse(text) as XmlElement;

export const childrenOf = (
  element: XmlElement | undefined,
  name: string,
): XmlElement[] => {
  const children = element?.[name];
  return Array.isArray(children)
    ? children.filter((child): child is XmlElement => typeof child === "object")
    : [];
};

const stringOf = (element: XmlElement, key: string): string | undefined => {
  const value = element[key];
  return typeof value === "string" ? value : undefined;
};

export const textOf = (element: XmlElement | undefined): string =>
  (element && stringOf(element, "#text")) ?? "";

export const attributeOf = (
  element: XmlElement,
  name: string,
): string | undefined => stringOf(element, `@${name}`);

/**
 * A big integer, because a time counted from 1970 in tenths of a microsecond
 * does not fit in a number.
 * @throws Error when it is written and is not an integer of a sane size
 */
export const integerOf = (
  element: XmlElement,
  name: string,
  absent: bigint,
): bigint => {
  const text = attributeOf(element, name);
  if (text === undefined) return absent;
  if (!/^-?\d{1,20}$/.test(text)) throw new Error(`${name} is not an integer`);
  return BigInt(text);
};

const DURATION =
  /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d*)?)S)?)?$/;
const DAY = 24 * 60 * 60;
const UNITS = [365 * DAY, 30 * DAY, DAY, 60 * 60, 60, 1];

/** Reads a duration like `PT1H30M`. NaN when it is written wrong. */
export const secondsOf = (
  element: XmlElement,
  name: string,
): number | undefined => {
  const text = attributeOf(element, name);
  if (text === undefined) return undefined;
  const parts = DURATION.exec(text);
  return UNITS.reduce(
    (sum, unit, index) =>
      sum + unit * Number(parts ? (parts[index + 1] ?? 0) : NaN),
    0,
  );
};
