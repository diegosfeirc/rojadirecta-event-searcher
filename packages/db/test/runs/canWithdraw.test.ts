import { expect, test } from "vitest";
import { canWithdraw, keepReason } from "../../src/runs/canWithdraw.ts";
import { failedRun, okRun } from "../support/domainFixtures.ts";

test("trusts a source that gave a full answer", () => {
  expect(canWithdraw(okRun("site-a"))).toBe(true);
  expect(keepReason(okRun("site-a"))).toBeUndefined();
});

test.each([
  ["failed", failedRun("site-a")],
  ["discarded", okRun("site-a", { discarded: 1 })],
  ["empty", okRun("site-a", { accepted: 0 })],
] as const)("withdraws nothing after a run that was %s", (reason, run) => {
  expect(canWithdraw(run)).toBe(false);
  expect(keepReason(run)).toBe(reason);
});
