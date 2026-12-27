import react from "@vitejs/plugin-react";
import { configDefaults, defineProject } from "vitest/config";

export default defineProject({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    // Playwright owns test/e2e: Vitest would also pick up its *.spec.ts files.
    exclude: [...configDefaults.exclude, "test/e2e/**"],
  },
});
