import type { SourceRun } from "@event-searcher/core";

/** Why what is missing from an answer may still be on the site. */
export type KeepReason = "failed" | "discarded" | "empty";

/**
 * Why nothing may be withdrawn because of this run, or `undefined` if it may:
 * - `failed`: the source did not answer.
 * - `discarded`: some items were not valid, and what is missing may be one of them.
 * - `empty`: the source gave nothing. A problem of the site is more likely than
 *   everything being cancelled at once.
 */
export const keepReason = (run: SourceRun): KeepReason | undefined => {
  if (run.status === "failed") return "failed";
  if (run.discarded > 0) return "discarded";
  return run.accepted === 0 ? "empty" : undefined;
};

/** Whether what this source gave before and is now missing is really gone. */
export const canWithdraw = (run: SourceRun): boolean =>
  keepReason(run) === undefined;
