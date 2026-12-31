/**
 * How alike two texts are, from 0 to 1: the share of letters that need no
 * change to turn one into the other. Two swapped neighbours count as one
 * change, because `Purude` is a common kind of typo.
 */
export const similarity = (a: string, b: string): number => {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
};

/** The most that `similarity` could give, from the lengths alone: much cheaper, to discard a pair before measuring it. */
export const highestSimilarity = (a: string, b: string): number => {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - Math.abs(a.length - b.length) / longest;
};

/** Optimal string alignment distance, keeping only the last rows of its table. */
const editDistance = (a: string, b: string) => {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, column) => column);
  for (let row = 1; row <= a.length; row++) {
    const current = [row];
    for (let column = 1; column <= b.length; column++) {
      const isEqual = a[row - 1] === b[column - 1];
      const isSwap =
        a[row - 1] === b[column - 2] && a[row - 2] === b[column - 1];
      current[column] = Math.min(
        (previous[column] ?? Infinity) + 1,
        (current[column - 1] ?? Infinity) + 1,
        (previous[column - 1] ?? Infinity) + (isEqual ? 0 : 1),
        isSwap ? (beforePrevious[column - 2] ?? Infinity) + 1 : Infinity,
      );
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length] ?? Infinity;
};

/** @throws RangeError when the threshold could never be a similarity */
export const assertThreshold = (threshold: number): void => {
  if (!(threshold >= 0 && threshold <= 1)) {
    throw new RangeError(`The threshold ${threshold} is not from 0 to 1.`);
  }
};
