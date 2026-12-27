import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});

test("starts with the core package linked", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

  await import("./index.ts");

  expect(log).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^Worker ready\..*searchAndFindVideo/),
  );
});
