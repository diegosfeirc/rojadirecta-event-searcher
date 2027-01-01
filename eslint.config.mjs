import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

/**
 * Import layers of packages/core/src, from the top. A file may import only from
 * the layers below it, and the units of one layer never import each other.
 * A unit is a loose file or a flat folder: `sources/*` is one level deeper, and
 * no unit has subfolders.
 */
const coreLayers = [
  // Entry points: nothing imports them.
  [
    { dir: "cli" },
    { file: "browser.ts" },
    { file: "index.ts" },
    { file: "providers.ts" },
  ],
  [{ file: "config.ts" }], // only the entry points read it, the rest receives parameters
  [{ file: "watchEvent.ts" }],
  [{ file: "searchAndFindVideo.ts" }],
  [
    { dir: "sources/*" },
    { dir: "aggregator" },
    { dir: "search" },
    { dir: "ranking" },
    { dir: "streams" },
    { dir: "playback" },
    { dir: "measurement" },
  ],
  [{ dir: "scraping" }],
  [{ dir: "chromium" }],
  [{ dir: "names" }],
  [{ dir: "dictionary" }],
  [{ dir: "domain" }, { dir: "time" }, { file: "errors.ts" }],
];

/** Regex source of the start of an import of our own code, by path or by package name. */
const OWN_CODE = "(?:\\.|@event-searcher/)";

const nameOf = (unit) => unit.dir ?? unit.file;

/** Regex source of the import paths that reach `unit` from `depth` folders below src. */
const pathsTo = (unit, depth) => {
  const up = depth === 0 ? "\\./" : "\\.\\./".repeat(depth);
  return unit.dir
    ? `${up}${unit.dir.replace("*", "[^/]+")}/[^/]+\\.ts`
    : `${up}${unit.file.replace(".", "\\.")}`;
};

// Written as an allowlist: whatever is not listed is forbidden, so a folder
// added later cannot be imported until a layer lists it.
const layerRule = (unit, lowerUnits) => {
  const depth = unit.dir ? unit.dir.split("/").length : 0;
  const allowed = lowerUnits.map((lower) => pathsTo(lower, depth));
  if (unit.dir) allowed.push("\\./[^/]+\\.ts"); // the files of its own folder
  const allowedNames = [
    ...(unit.dir ? ["its own folder"] : []),
    ...lowerUnits.map(nameOf),
  ];
  const rule = allowedNames.length
    ? `may import only ${allowedNames.join(", ")}`
    : "may not import any other file of core";
  return {
    files: [`packages/core/src/${unit.dir ? `${unit.dir}/**` : unit.file}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: `^(?!(?:${allowed.join("|")})$)${OWN_CODE}`,
              message: `${nameOf(unit)} ${rule}. See coreLayers in eslint.config.mjs.`,
            },
          ],
        },
      ],
    },
  };
};

// A file or folder that no layer lists yet may not import anything. The rules
// of the listed units come after this one and replace it for their own files.
const unlistedRule = {
  files: ["packages/core/src/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            regex: `^${OWN_CODE}`,
            message:
              "This file is in no layer of coreLayers, so it may not import anything. Add its file or folder to coreLayers in eslint.config.mjs.",
          },
        ],
      },
    ],
  },
};

const coreLayerRules = coreLayers.flatMap((layer, index) =>
  layer.map((unit) => layerRule(unit, coreLayers.slice(index + 1).flat())),
);

export default defineConfig([
  globalIgnores([
    "**/dist/",
    "**/.next/",
    "**/.vercel/",
    "**/test-results/",
    "**/next-env.d.ts",
  ]),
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
  unlistedRule,
  ...coreLayerRules,
  prettier, // always last
]);
