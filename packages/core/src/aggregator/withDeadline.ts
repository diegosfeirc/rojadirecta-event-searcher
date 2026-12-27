export interface DeadlineOptions {
  timeoutMs: number;
  /** Builds the reason of the abort, and of the rejection, when time runs out. */
  timeoutError: () => Error;
  /** Ends the work early, with the reason of this signal. */
  signal?: AbortSignal;
}

/**
 * Runs `work` until it ends, its time runs out or `signal` aborts, whichever
 * comes first. The work gets a signal that aborts in the last two cases. If it
 * ignores that signal it goes on alone, and whatever it ends with is dropped.
 *
 * Whatever the work throws arrives as an `Error`. The reason of `signal` is
 * the caller's, so it arrives untouched.
 */
export const withDeadline = async <T>(
  work: (signal: AbortSignal) => Promise<T>,
  { timeoutMs, timeoutError, signal }: DeadlineOptions,
): Promise<T> => {
  // An abort that already happened would never reach the listener.
  signal?.throwIfAborted();

  const controller = new AbortController();
  const aborted = Promise.withResolvers<never>();
  // Registered before the work starts, so it runs before the listeners of the
  // work and the reason of the abort wins over what the work rejects with.
  controller.signal.addEventListener(
    "abort",
    () => aborted.reject(controller.signal.reason),
    { once: true },
  );
  const onCallerAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onCallerAbort, { once: true });
  // Not AbortSignal.timeout: its timer does not keep the process alive.
  const timer = setTimeout(() => controller.abort(timeoutError()), timeoutMs);

  try {
    // The race also handles the late rejection of a work that was left behind.
    return await Promise.race([
      aborted.promise,
      runWork(work, controller.signal),
    ]);
  } finally {
    clearTimeout(timer);
    // The caller's signal may live as long as the process.
    signal?.removeEventListener("abort", onCallerAbort);
  }
};

// Async, so that a synchronous throw becomes a rejection too.
const runWork = async <T>(
  work: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
): Promise<T> => {
  try {
    return await work(signal);
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("Something that is not an Error was thrown.", {
      cause: error,
    });
  }
};
