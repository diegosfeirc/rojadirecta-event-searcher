# Workflow: from branch to production

Every change reaches production through two pull requests. The first one goes to `development` and is tested on a dev deployment. The second one releases `development` to `main` and is deployed to production only after the owner approves it.

## Branches

- Work on `feat/<ID>-<description>` branches created from `development`.
- Open the PR to `development`, with a title `[Dev] Short description`.
- When `development` is ready to ship, open a PR from `development` to `main`, with a title `[Prod] Short description`.
- A hotfix goes through `development` too: a PR straight to `main` would never have the `e2e` check that `main` requires.

Both branches accept only pull requests with `verify` green, and only merge commits. `main` also needs `e2e` green.

## Pipeline

| When                   | Workflow          | What happens                                                                          |
| ---------------------- | ----------------- | ------------------------------------------------------------------------------------- |
| PR to any branch       | `ci.yml`          | `verify`: lint, format check, typecheck, tests and build                              |
| Merge to `development` | `deploy-dev.yml`  | `verify`, then `deploy` (a Vercel preview, linked to the dev URL), then `e2e`         |
| Merge to `main`        | `deploy-prod.yml` | `verify`, then the owner approves, then a staged deploy, a smoke test and the promote |

In `deploy-prod.yml` the new version is first uploaded without being published. If the smoke test fails, production keeps the previous version. After the promote, the workflow checks that the public URL answers without a login.

`e2e` runs even when `deploy` fails, and then fails on purpose: GitHub counts a skipped required check as passed.

## Environments

|                 | `dev`                                 | `prod`                                       |
| --------------- | ------------------------------------- | -------------------------------------------- |
| URL             | https://event-searcher-dev.vercel.app | https://event-searcher.vercel.app            |
| Who can open it | Vercel login (Vercel Authentication)  | Anyone                                       |
| Deploys         | Only from `development`               | Only from `main`, after the owner's approval |
| Vercel target   | Preview                               | Production                                   |

There is one Vercel project, `event-searcher`, not connected to Git: the workflows deploy with the Vercel CLI, so Vercel never builds on its own. Hobby has no custom environments, so dev is a preview deployment.

Each GitHub environment has:

- Secrets `VERCEL_TOKEN` and `VERCEL_AUTOMATION_BYPASS_SECRET`.
- The variable `APP_DOMAIN`, the domain of the table above.

`VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are repository variables.

### Renewing a token

Vercel tokens expire. To renew one, create a new token in Vercel (limited to the project, with an expiry date), then set it from your own terminal so that it never goes through a chat or a log:

```sh
gh secret set VERCEL_TOKEN --env dev
gh secret set VERCEL_TOKEN --env prod
```

A token is limited to a project, not to an environment, so the dev token could also publish to production without the approval. This risk is accepted: the token reaches only the steps of `deploy-dev.yml` that call Vercel, never the build, and that workflow only runs code merged through a PR. Separating them for real needs a second Vercel project.

The bypass secret is made in the project settings of Vercel (Deployment Protection, Protection Bypass for Automation). It lets the tests open protected deployments. Set it the same way, with `gh secret set VERCEL_AUTOMATION_BYPASS_SECRET --env <env>`.

## Approving a production deploy

After a merge to `main`, the `Deploy prod` run waits in Actions. Open it, choose **Review deployments**, select `prod` and approve. Nothing is published before that.

GitHub does not let anyone approve their own PR, so the PRs need no approval and this step is the approval.

Do not merge to `main` while a production deploy is running: a new run cancels the one in progress, even if it was already approved. If that happens, approve the newest run.

## Rulesets

The files in `.github/rulesets/` are the source of truth, but GitHub does not read them on its own. They are changed only by the owner, never by an agent or a script.

- `protected-branches.json`: on `main` and `development`, only PRs with `verify` green, merge commits only, no force pushes, no deletion.
- `release-gate.json`: on `main`, the check `e2e` must be green. Create it after the first green `e2e` on `development`, or a PR to `main` would wait for a check that never ran.

Create a ruleset:

```sh
gh api -X POST repos/diegosfeirc/rojadirecta-event-searcher/rulesets \
  --input .github/rulesets/release-gate.json
```

After editing a file, update the ruleset. `gh ruleset list` shows the id:

```sh
gh api -X PUT repos/diegosfeirc/rojadirecta-event-searcher/rulesets/<id> \
  --input .github/rulesets/protected-branches.json
```

## The e2e tests

`apps/web/test/e2e/` holds the Playwright tests. With `BASE_URL` they test a deployment and send the bypass secret. Without it they build and start the app on this machine, so port 3000 must be free (stop `pnpm dev` first):

```sh
pnpm --filter @event-searcher/web exec playwright install chromium   # once
pnpm --filter @event-searcher/web e2e
```

The tests never save traces, screenshots or videos: they would keep the request headers, and this repository is public.

## Code review

CodeRabbit reviews PRs to `development` and only advises: it does not approve and it does not block. It skips `[Prod]` PRs. Its settings are in `.coderabbit.yaml`. On a repository with few stars it may not start by itself: comment `@coderabbitai review`.

## Rolling back

Run these from your own terminal, after `vercel login`, with the CLI version of `.github/actions/vercel-deploy/action.yml`:

```sh
pnpm dlx vercel@<version> rollback <previous-deployment-url>
pnpm dlx vercel@<version> promote <deployment-url>   # to undo the rollback
```

The previous URL is in the "Publish the deployment" step of the successful `Deploy prod` run before the one that published the current version. Do not take it from the list in Vercel, which also shows versions that failed their smoke test and were never published. Without a URL, `rollback` only prints a status and changes nothing.

On Hobby, a rollback only goes back to the previous production deployment. For anything older, open a PR that reverts the change.
