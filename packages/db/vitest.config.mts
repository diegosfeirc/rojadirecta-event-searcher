import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Every file starts a Postgres of its own, which can take seconds on a slow
    // machine.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
