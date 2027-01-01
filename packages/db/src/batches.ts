/** Postgres takes 65,535 parameters per query, and no table has 20 columns. */
const BATCH_SIZE = 1_000;

/** The rows in groups that fit in one insert. None when there are no rows, which an insert refuses. */
export function* inBatches<T>(rows: readonly T[]): Generator<T[]> {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    yield rows.slice(start, start + BATCH_SIZE);
  }
}
