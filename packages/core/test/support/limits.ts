/** Limit of an attempt that must succeed. Generous, because success returns early. */
export const GENEROUS_LIMIT_MS = 5_000;

/** Limit of an attempt that must stay open while the test waits for Chromium to react. */
export const GATED_LIMIT_MS = 20_000;

/** How long to wait for Chromium. Below GATED_LIMIT_MS, so that the attempt is still open. */
export const REACTS_WITHIN_MS = 15_000;
