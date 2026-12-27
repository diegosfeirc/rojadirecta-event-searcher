import { defineConfig, devices } from "@playwright/test";

// With BASE_URL the tests run against a deployment. Without it they build and
// start the app on this machine.
const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "./test/e2e",
  // Generous limits: a limit must never decide the result, and a passing test
  // returns early anyway.
  timeout: 2 * 60_000,
  expect: { timeout: 30_000 },
  // This repo is public: no trace, screenshot or video, because they would
  // keep the request headers, and with them the bypass secret.
  use: {
    baseURL,
    trace: "off",
    screenshot: "off",
    video: "off",
    extraHTTPHeaders: bypassSecret
      ? { "x-vercel-protection-bypass": bypassSecret }
      : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "pnpm build && pnpm start",
        url: baseURL,
        // A server that is already running may serve another version of the code.
        reuseExistingServer: false,
        timeout: 10 * 60_000, // the build runs before the server answers
      },
});
