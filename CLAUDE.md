# Event Searcher

A pnpm monorepo: `packages/core` (the scraper), `packages/db` (the database),
`apps/worker` and `apps/web`.
Commands, requirements and CI are in [README.md](README.md).

## Code structure

These rules are written for `packages/core`, where most of the code lives. The
other workspaces follow them too.

- Group code by domain in folders (`chromium/`, `streams/`, `playback/`). Never
  create `utils/`, `helpers/` or `common/`. The folders are flat: a topic that
  outgrows its folder gets its own, not a subfolder.
- A file with one main export is named after it (`StreamTab.ts` holds
  `StreamTab`). A file with several exports is named after its single topic
  (`tabs.ts`, `errors.ts`). Classes use PascalCase file names, functions camelCase.
- Use a class when there is state, a lifecycle, or several functions that share
  the same parameters. Use a function for the rest. Never a class with only
  static members.
- Selectors and the layout of a website stay inside `sources/<site>/`, so that a
  new site is a new folder.
- A file imports only from lower layers: entry points (`cli/`, `browser.ts`,
  `index.ts`, `providers.ts`), `config.ts`, `watchEvent`, `searchAndFindVideo`,
  then `sources/`, `aggregator/`, `search/`, `ranking/`, `streams/`,
  `playback/` and `measurement/` (which never import each other), `scraping/`
  (what the sources share to read a site), `chromium/`, `names/`, `dictionary/`
  (only data), and last `domain/` (the events, streams and the `SourceProvider`
  contract), `time/` and `errors.ts`, which import no other layer. This way a
  site, the search or the playback can change without touching the others.
  ESLint enforces it: see `coreLayers` in `eslint.config.mjs`, where a new file
  or folder of `src/` must be listed before it can import anything.
- Only the entry points read the environment, through `loadConfig(process.env)`
  in `config.ts`. Everything below receives plain parameters. A new variable
  goes in the schema and in `.env.example`, and a test checks that both agree.

## Database

`packages/db` saves the events, streams and runs in Postgres with Drizzle.

- Its layers, from the top: entry points (`cli/`, `index.ts`), `config.ts`,
  `openDatabase.ts`, `runMigrations.ts`, `deleteExpired.ts` and `local/` (the
  database of development), then `events/` and `streams/` (which never import
  each other), `runs/`, and last `schema.ts`, `batches.ts` and `isOneOf.ts`.
  ESLint does not check them yet.
- `reconcileEvents` decides and `EventStore` reads and writes. A new rule about
  what to keep or delete goes in the first one, which needs no database.
- Transactions lock in one order, or two of them could wait for each other
  forever: `lockEvents`, then rows of `events` sorted by id, then the rest.
- After changing `schema.ts`, run `pnpm db:generate` and commit the migration.
  Never edit one that is already in `development`.
- When a branch with a migration integrates `development` and it brought another
  one, restore `packages/db/migrations/` to the version of `development` and run
  `pnpm db:generate` again: Drizzle skips every migration older than the last
  one that a database applied.
- drizzle-orm and drizzle-kit are pinned to 0.x. Their website already describes
  1.0, so trust the installed types over it.

## Tests

- Tests live in `test/`, mirroring `src/`: `src/sources/rojadirecta/RojadirectaPage.ts`
  is tested by `test/sources/rojadirecta/RojadirectaPage.test.ts`. Never put a
  test next to the code.
- Helpers shared by tests go in `test/support/`. `siteTest.ts` provides the
  `browser` and `site` fixtures for the tests that need Chromium.
- The tests of `packages/db` run on PGlite, a Postgres in memory. The only ones
  that need a real server are in `test/concurrency.test.ts`: they run when
  `DATABASE_TEST_URL` is set and fail without it in CI.
- Tests never reach the real network: the fake site serves everything. The only
  exception is the Playwright e2e tests of `apps/web`, in `test/e2e/`, which
  open a deployment.
- A time limit must never decide whether a test passes or fails. Wait for the
  event itself, and keep limits generous so success returns early.

## Releases

How a change reaches production is in [docs/workflow.md](docs/workflow.md). For agents:

- Never approve a deployment of the `prod` environment: only the owner does.
- Never create, edit or delete a ruleset, and never merge with `--admin`.
- Never put a secret in a log, a file or a chat.

## When in doubt

Check the official documentation of the tool, not memory: Vitest, Playwright,
ESLint, TypeScript and Next.js change often, and this repo uses recent versions.
