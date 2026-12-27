import { getEventListeners } from "node:events";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { withDeadline } from "../../src/aggregator/withDeadline.ts";

const TIMED_OUT = new Error("timed out");
const LIMIT = { timeoutMs: 1_000, timeoutError: () => TIMED_OUT };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Rejects with its own error, not with the reason, as soon as it is aborted. */
const failOnAbort = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("page closed")));
  });

test("gives the result and leaves no timer or listener behind", async () => {
  const { signal } = new AbortController();
  const work = Promise.withResolvers<string>();

  const result = withDeadline(() => work.promise, { ...LIMIT, signal });
  expect(vi.getTimerCount()).toBe(1);
  expect(getEventListeners(signal, "abort")).toHaveLength(1);
  work.resolve("done");

  await expect(result).resolves.toBe("done");
  expect(vi.getTimerCount()).toBe(0);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

test("leaves no timer or listener behind when the work fails", async () => {
  const { signal } = new AbortController();
  const failure = new Error("site down");

  await expect(
    withDeadline(() => Promise.reject(failure), { ...LIMIT, signal }),
  ).rejects.toBe(failure);
  expect(vi.getTimerCount()).toBe(0);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

test("aborts the work when time runs out, and the timeout wins over its error", async () => {
  let workSignal: AbortSignal | undefined;
  const result = withDeadline((signal) => {
    workSignal = signal;
    return failOnAbort(signal);
  }, LIMIT);
  const rejection = expect(result).rejects.toBe(TIMED_OUT);

  await vi.advanceTimersByTimeAsync(999);
  expect(workSignal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);

  await rejection;
  expect(workSignal?.reason).toBe(TIMED_OUT);
});

test("does not wait for work that ignores its signal, nor for its late rejection", async () => {
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  try {
    const work = Promise.withResolvers<never>();
    const rejection = expect(
      withDeadline(() => work.promise, LIMIT),
    ).rejects.toBe(TIMED_OUT);
    await vi.advanceTimersByTimeAsync(1_000);
    await rejection;

    work.reject(new Error("too late"));
    // Node reports unhandled rejections before the next macrotask.
    vi.useRealTimers();
    await new Promise((resolve) => setImmediate(resolve));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off("unhandledRejection", unhandled);
  }
});

test("turns a synchronous throw into a rejection", async () => {
  const bug = new TypeError("not a function");

  await expect(
    withDeadline(() => {
      throw bug;
    }, LIMIT),
  ).rejects.toBe(bug);
  expect(vi.getTimerCount()).toBe(0);
});

test("wraps what is not an Error and keeps it as the cause", async () => {
  const result = withDeadline(() => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- what a careless provider does
    throw "site down";
  }, LIMIT);

  await expect(result).rejects.toBeInstanceOf(Error);
  await expect(result).rejects.toMatchObject({ cause: "site down" });
});

test("ends with the untouched reason of the caller's signal", async () => {
  const controller = new AbortController();
  let workSignal: AbortSignal | undefined;
  const result = withDeadline(
    (signal) => {
      workSignal = signal;
      return failOnAbort(signal);
    },
    { ...LIMIT, signal: controller.signal },
  );

  controller.abort("shutdown");

  await expect(result).rejects.toBe("shutdown");
  expect(workSignal?.reason).toBe("shutdown");
  expect(vi.getTimerCount()).toBe(0);
  expect(getEventListeners(controller.signal, "abort")).toHaveLength(0);
});

test("never starts the work when the caller's signal was already aborted", async () => {
  const reason = new Error("shutdown");
  const work = vi.fn(() => Promise.resolve("done"));

  await expect(
    withDeadline(work, { ...LIMIT, signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);
  expect(work).not.toHaveBeenCalled();
});
