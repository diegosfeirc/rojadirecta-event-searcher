import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["**/dist/", "**/.next/", "**/next-env.d.ts"]),
  js.configs.recommended,
  // Before typescript-eslint: Next.js sets its own parser, which has no type information.
  {
    files: ["apps/web/**/*.{ts,tsx,mts}"],
    extends: [nextVitals],
    settings: { next: { rootDir: `${import.meta.dirname}/apps/web/` } },
  },
  {
    files: ["**/*.{ts,tsx,mts}"],
    extends: [
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // Config files are not part of every tsconfig, so lint them without type information.
  {
    files: ["**/*.config.{ts,mts}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier, // always last
]);
