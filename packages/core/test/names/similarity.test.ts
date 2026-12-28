import { expect, test } from "vitest";
import {
  assertThreshold,
  highestSimilarity,
  similarity,
} from "../../src/names/similarity.ts";

test.for<[string, string, string, number]>([
  ["equal texts", "chelsea", "chelsea", 1],
  ["a missing letter", "elverberg", "elversberg", 0.9],
  ["an extra letter", "commmanders", "commanders", 1 - 1 / 11],
  ["a replaced letter", "kansas", "kanzas", 1 - 1 / 6],
  ["two swapped letters, as one mistake", "purude", "purdue", 1 - 1 / 6],
  ["nothing in common", "abc", "xyz", 0],
  ["one empty text", "abc", "", 0],
  ["two empty texts", "", "", 1],
])("measures %s", ([, a, b, expected]) => {
  expect(similarity(a, b)).toBeCloseTo(expected);
  expect(similarity(b, a)).toBeCloseTo(expected);
});

test.for<[string, string]>([
  ["elverberg", "elversberg"],
  ["ab", "abc"],
  ["", "abc"],
  ["", ""],
])(
  "reaches the highest similarity when %s only misses letters of %s",
  ([a, b]) => {
    // Equal and not close: a lower limit would discard a pair that is on the threshold.
    expect(highestSimilarity(a, b)).toBe(similarity(a, b));
    expect(highestSimilarity(b, a)).toBe(similarity(a, b));
  },
);

test("accepts a threshold from 0 to 1", () => {
  expect(() => assertThreshold(0)).not.toThrow();
  expect(() => assertThreshold(1)).not.toThrow();
});

test.for([-0.1, 1.1, NaN, Infinity])("rejects the threshold %d", (value) => {
  expect(() => assertThreshold(value)).toThrow(RangeError);
});
