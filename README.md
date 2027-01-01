# Rojadirecta Event-Searcher (Work in Progress)

[![Deploy prod](https://github.com/diegosfeirc/rojadirecta-event-searcher/actions/workflows/deploy-prod.yml/badge.svg?branch=main&event=push)](https://github.com/diegosfeirc/rojadirecta-event-searcher/actions/workflows/deploy-prod.yml)

A scraper to quickly and efficiently search for sports event streams on Rojadirecta, using filters for video quality, playback, and language, avoiding annoying ads.

## Introduction

Rojadirecta is a well-known website for providing links to live broadcasts of sports events from around the world. Founded in 2005, it has become popular among sports fans looking to watch matches online for free.

### Upsides

1. It allows you to watch sports events for free, which is attractive for those who don't want to pay for subscription services.
2. It offers links to a wide range of sports, from soccer and basketball to less popular sports.
3. Provides access to broadcasts of sports events from around the world, which can be useful for fans who want to watch matches that are not available in their region.

### Downsides

1. Many of the links are loaded with excessive and intrusive advertising, which is very annoying and affects the viewing experience.
2. The quality of broadcasts can vary significantly, with issues like buffering, low resolution, or interrupted streams.
3. Due to the two problems above, the search for a quality live broadcast requires a LOT of TIME and PATIENCE.

## Solution

The Rojadirecta Event-Searcher is a scrapper that saves the user the time and hassle that comes with the process of searching for a quality live stream. This program quickly and efficiently searches for the desired sport event through quality, language and playback filters, avoiding ads and pop-ups.

In this way, the user will be able to watch live broadcasts of their favorite sports events in a simple way, free of annoying ads and with no cost.

## Development

This repository is a pnpm monorepo.

### Requirements

- Node.js 26 (`nvm use` reads `.nvmrc`)
- pnpm 12, [installed separately](https://pnpm.io/installation) because Node.js 26 does not include Corepack. pnpm switches to the exact version pinned in `packageManager`.

### Commands

Run them from the repository root:

- `pnpm install` installs the dependencies of every workspace.
- `pnpm --filter @event-searcher/core exec playwright install chromium` downloads the Chromium that Playwright drives. Run it once after `pnpm install`, and again whenever Playwright is upgraded. The scraper and `pnpm test` need it. It must be the full Chromium, which this command installs, and not only the headless shell (`--only-shell`): DNS over HTTPS does not work in the shell, and the tests and CI check it.
- `pnpm build` builds core, the database package, the worker and the web app.
- `pnpm dev` builds core, then runs core, the worker and the web app in watch mode. The web app is served at http://localhost:3000.
- `pnpm --filter @event-searcher/core scrape "Albany - Syracuse"` runs the scraper once for that event (the quotes are optional). With the default configuration it opens a visible browser window, plays the stream and ends when you close the tab. It reads the [configuration](#configuration) first, and it exits with code 1 and a message, followed by a line per detail (the invalid variables, or the links that were tried), if something fails.
- `pnpm db:start` serves a local Postgres at `127.0.0.1:5433` until you press Ctrl+C. There is nothing to install, and its data stays in `packages/db/.pglite/`: delete that folder to start again. Only for development.
- `pnpm db:migrate` creates or updates the tables of the database of `DATABASE_URL`, by default the local one. Running it again does nothing.
- `pnpm db:generate` writes the migration of a change in `packages/db/src/schema.ts`. Commit it with the change.
- `pnpm db:check` fails if a migration is missing or not committed. CI runs it.
- `pnpm lint` runs ESLint with type-aware rules and fails on any warning. It builds core and generates the web route types first, so it works on a fresh clone.
- `pnpm typecheck` runs `tsc --noEmit` in every workspace, after the same preparation as `pnpm lint`.
- `pnpm format` formats the whole repository with Prettier.
- `pnpm format:check` fails if any file is not formatted. CI runs it.
- `pnpm test` builds core, then runs the Vitest tests of every workspace in one process. The core tests drive a real headless Chromium, so install it first (see above). They never reach the network. Filter with `pnpm test --project @event-searcher/core`. The tests of concurrent saves need a real Postgres and are skipped without one: set `DATABASE_TEST_URL` to a server where they may create and delete databases of their own.
- `pnpm test:watch` does the same in watch mode. Core is built only at startup, so restart it to test the worker against core changes.
- `pnpm --filter @event-searcher/web e2e` runs the Playwright smoke test of the web app: it builds and starts the app, or tests a deployment when `BASE_URL` is set. Install Chromium first with `pnpm --filter @event-searcher/web exec playwright install chromium`.

To keep `git blame` useful after the formatting commit, run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once. GitHub applies that file on its own.

### Configuration

`scrape` reads its settings from environment variables. To change them, copy [.env.example](.env.example) to `.env` in the root of the repository: it lists every variable with its default and what it does. `.env` is ignored by git. A variable set in your shell wins over `.env`, even an empty one: it takes the default, not the value in `.env`. Node prints a notice that it did not find `.env` when you have none: it is harmless, and the defaults apply.

If a value is not valid, `scrape` prints which variables to fix, never their values, and exits with code 1 before it opens the browser.

`DOH_RESOLVER` makes Chromium resolve names over HTTPS, for when your provider blocks the site by DNS. It launches the full Chromium with a temporary profile that is removed when the browser closes, and the resolver you choose sees every name the browser looks up. It also opens one extra blank window, which closes when the command ends. If the resolver does not work, `scrape` reports that the site is unavailable. `SOURCES`, `SOURCE_TIMEOUT_MS` and `SOURCE_CONCURRENCY` are for the source aggregator and have no effect yet.

`DATABASE_URL` says where Postgres is. Only `pnpm db:migrate` reads it for now, from the same `.env`, and it never prints it.

### Database

Events, their streams and how each source did are stored in Postgres, both in development and in production. Drizzle has different tables, types and migrations for each engine, so SQLite in development would mean two schemas to keep equal, and tests that prove nothing about production. Instead, development and the tests run [PGlite](https://pglite.dev), which is Postgres embedded in Node.js.

If a branch with a migration integrates another one from `development`, generate yours again: Drizzle skips every migration older than the last one that a database applied. Restore `packages/db/migrations/` to the version of `development` and run `pnpm db:generate`.

### Continuous integration and deploys

The `CI` workflow runs on every pull request. Its single `verify` job runs lint, format check, typecheck, migrations check, tests and build, with a Postgres server for the tests of concurrent saves. It installs the full Chromium (DNS over HTTPS needs it, the headless shell is not enough). Merging to `development` or `main` runs `verify` again and then deploys to Vercel. The branches, the environments, the rulesets and the rollback are in [docs/workflow.md](docs/workflow.md).

### Layout

Each workspace keeps its tests in a `test/` folder that mirrors its sources, never next to them.

- `packages/core`: the scraper (`@event-searcher/core`). It is compiled to `dist/` and consumed through three entries: `@event-searcher/core/browser` (the scraper and the stream meter, which load Playwright), `@event-searcher/core/providers` (the adapter of each site, which loads the HTML parser) and `@event-searcher/core` (the domain model, the source aggregator, the stream ranking, the event search and the times of Chile, which load neither). Its sources are grouped by domain, and a file imports only from the layers below it (ESLint enforces it):
  - `src/browser.ts`, `src/index.ts`, `src/providers.ts` and `src/cli/`: the scraper API, the API of everything that needs no browser, the providers of the sites, and the `scrape` command, which are the entry points.
  - `src/config.ts`: the zod schema of the environment variables and `loadConfig`, which turns them into a typed `Config`. Only the entry points call it: everything else receives plain parameters.
  - `src/watchEvent.ts`: searches an event and plays its stream until the tab is closed.
  - `src/searchAndFindVideo.ts`: searches an event and finds a video of its streams.
  - `src/sources/`: a folder for each website, with everything that knows its layout. `batmanstream` and `futbolparatodostv` always report that their site is unavailable, because it had no readable schedule on 2026-12-31.
  - `src/scraping/`: what the sources share. `ScheduleProvider` tries the URLs of a site, each with a time limit, and `ScheduleBuilder` turns its rows into events with ids that last, joins the repeated ones and tells an empty day from a page that nobody can read. The rest reads encodings, times, sports and languages.
  - `src/aggregator/`: asks several sources at once, each with a time limit, merges the events that are the same match and reports how each source did. It knows no website: it receives the providers.
  - `src/search/`: finds events by any name of their teams or league, and forgives typos. It loads the whole dictionary, so call it from the server.
  - `src/ranking/`: scores a stream from 0 to 1 and sorts the streams of an event from the best to the worst. The score is the weighted average of quality, language, latency, ads and the stability of the source, with quality first by default. Data that is not known scores in the middle, so it beats bad data and loses to good data, except an unknown language, which scores half of the last preferred one and so loses to every language of the list. Weights and preferred languages come from `scoringPreferencesSchema`.
  - `src/streams/`: tries the links of an event until one shows a video.
  - `src/playback/`: plays the video and follows the tab until the user closes it.
  - `src/measurement/`: opens streams, without playing them, to measure their real quality and latency, and drops the ones that no longer exist. It finds the HLS or DASH playlist that the player of the page asks for, and downloads the start of one segment from the same iframe, because many sites answer 404 to anyone else. Only a 404 or 410 drops a stream: whatever else fails leaves it as `unknown`. Without a master playlist the height is read from the segment, which works for MPEG-TS with H.264 that is not encrypted. Give it the full Chromium: some sites refuse the headless shell, and their streams would end as `unknown`.
  - `src/chromium/`: launching Chromium and opening tabs.
  - `src/names/`: reads the names of teams and leagues, and tells which ones, and which events, are the same.
  - `src/dictionary/`: the other names of teams and leagues. It is only data (see below).
  - `src/time/`: turns the local time of a site into an instant, and an instant into the day and time of Chile, and limits how long a task can take.
  - `src/domain/`: the zod schemas and types of `SportsEvent` and `Stream`, and the `SourceProvider` interface that every source implements. It imports no other folder of core, and a test checks that the root entry never loads Playwright.
  - `src/errors.ts`: the typed errors.
  - `test/`: the tests, with the fake site, the page builders and the `FakeProvider` they share in `test/support/`.
- `packages/db`: the database (`@event-searcher/db`), without Playwright. The worker will write in it and the web app read from it, but neither uses it yet.
  - `src/events/`: `EventStore` saves an answer of the aggregator and reads the events. Each event has a uuid that stays the same between answers, even if its time or its sources change. `reconcileEvents` decides what to add, change, merge and withdraw: an upcoming match that its source stops listing is withdrawn, unless the source failed, gave invalid items or gave nothing.
  - `src/streams/`: `StreamStore` saves and reads the streams of an event, and keeps the measurements that a later answer lacks.
  - `src/runs/`: how each source did. `RunStore` gives the history that the ranking uses.
  - `src/deleteExpired.ts`: deletes the events that started more than 48 hours ago, with their streams, and the runs older than 7 days. Nothing calls it on its own yet.
  - `src/openDatabase.ts`, `src/config.ts` and `src/runMigrations.ts`: the pool of connections, `DATABASE_URL` and the migrations of `migrations/`.
  - `src/schema.ts`: the tables.
  - `src/local/` and `src/cli/`: the local database, and the commands `db:start` and `db:migrate`.
- `apps/worker`: Node process that will run the scraper in the background. Tests in `test/`.
- `apps/web`: Next.js web app. Pages in `app/`, tests in `test/`, and the e2e tests in `test/e2e/`.

### Adding the other name of a team or league

When a match shows up twice, its sources probably write a team in ways that no rule can match. Adding the missing name fixes it:

- A team: add the name to its line in the file of its sport in `packages/core/src/dictionary/`, like `"Portland Trail Blazers": ["Trail Blazers", "Blazers"]`, or add a line if the team is not there. The clubs of football are split in `chileanTeams.ts`, `europeanTeams.ts`, `mlsTeams.ts` and `footballTeams.ts`, the colleges of the United States are in `colleges.ts` and the national teams in `countries.ts`. Case, accents, punctuation and `FC` do not matter.
- A league: add the name to its `aliases` in `leagues.ts`. Its `name` is what the user sees, without the country, which goes in `country` (`CL`, or `GB-ENG` for England). International competitions have no `country`.

An alias must mean only one team in its sport, or one league. `Racing` or `Primera Division` are not good aliases, because they would hide matches of the others. Two leagues can share a `name`, like the `Bundesliga` of Germany and Austria, if their countries are different. A test fails when two entries share an alias.
