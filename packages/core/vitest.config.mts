import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests drive a real Chromium and wait for the generous limits of links
    // that must succeed, so they can legitimately take seconds on a slow machine.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
