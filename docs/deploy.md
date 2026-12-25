# Deploying with Cloudflare Workers Builds

Each Worker in this repository is a separate Workers project connected to the same Git repository (Cloudflare's monorepo setup). Every build runs `pnpm verify` and then the browser suites (`pnpm test:e2e`) first, so a lint error, type error, failing test, failing browser check or blown budget stops the deploy.

Variables and secrets are set by a person in the Cloudflare dashboard. Nothing in this file or the repository holds a real value.

## Build settings per Worker

Set these in the dashboard under **Workers & Pages** > *the Worker* > **Settings** > **Builds**.

| Setting | API Worker | App Worker |
| --- | --- | --- |
| Root directory | `apps/api` | `apps/app` |
| Build command | `pnpm verify && pnpm --filter @ce/app exec playwright install chromium && pnpm --workspace-root run test:e2e && pnpm build` | `pnpm verify && pnpm --filter @ce/app exec playwright install chromium && pnpm --workspace-root run test:e2e && pnpm build` |
| Deploy command | `pnpm run deploy` | `pnpm run deploy` |
| Production branch | `main` | `main` |
| Build watch paths | All paths (the default) | All paths (the default) |
| Build variable `NODE_VERSION` | `22` | `22` |
| Build variable `TURBO_TELEMETRY_DISABLED` | `1` | `1` |
| Build variable `WRANGLER_SEND_METRICS` | `false` | `false` |

The site is a Cloudflare Pages project, not a Worker: see "The site" below.

### What each deploy command runs

| Worker | `pnpm run deploy` runs |
| --- | --- |
| API (`zorli-api`) | `wrangler d1 migrations apply DB --remote --env staging && wrangler deploy --env staging`: pending D1 migrations are applied to the database bound as `DB` first, and only if they succeed is the new version deployed, so it never runs against an older schema. Migrations are append-only (AGENTS.md), so the version still serving while they run keeps working. |
| App (`zorli-app`) | `wrangler deploy --env=""`: uploads `dist/` (built by `pnpm build`) as static assets and the small Worker that answers `/config.json`. |

The API deploys the `staging` environment of `apps/api/wrangler.jsonc`: the Worker `zorli-api` with every binding of the file's top level plus the Browser Run binding `BROWSER`. The top level leaves it out because it always reaches Cloudflare, even under `wrangler dev`, and the Workers tests and `pnpm dev` read the top level and must never call it (without `BROWSER`, pages are read with the Worker's own fetch). Bindings are not inherited by environments, so `staging` repeats each of them; `packages/config/test/staging.test.js` fails if the two drift apart. The app has no such binding, so its `--env=""` names the top level of its `wrangler.jsonc` (the deployed Worker) explicitly. The `dev` environments are for `pnpm dev` only and never deploy. In a build, `wrangler d1 migrations apply` does not ask for confirmation. It takes no backup: before a deploy with migrations, note a Time Travel bookmark (`wrangler d1 time-travel info DB`) so the database can be restored to the moment before (docs/operations/restore.md).

## Connecting the repository (a person, in the dashboard)

Workers Builds is connected in the dashboard; agents do not do this (decision D-020 covers resources, not the GitHub connection). Deploy both Workers once with Wrangler first, then connect each existing Worker rather than creating a new one. Do this once for `zorli-api`, then again for `zorli-app`:

1. **Workers & Pages** > the Worker (`zorli-api`, then `zorli-app`) > **Settings** > **Builds** > **Connect**.
2. Choose **GitHub**, authorise the Cloudflare Workers and Pages GitHub app for the repository if asked, and pick this repository.
3. Fill in the settings from the table above: production branch `main`, root directory, build command, deploy command `pnpm run deploy`.
4. **Non-production branch builds**: turn them off. The API's deploy command migrates the shared staging database, so a branch build must never run it; preview versions are not used yet.
5. **API token**: let Cloudflare create the build token, then, under **My Profile** > **API Tokens**, edit that token and add **Account** > **D1** > **Edit** and **Account** > **Queues** > **Edit** (the API Worker's deploy applies D1 migrations and attaches queue consumers; the default build token covers only Workers Scripts, KV and R2). Use the same token for both Workers.
6. Under **Build variables and secrets** add `NODE_VERSION` = `22`, `TURBO_TELEMETRY_DISABLED` = `1`, `WRANGLER_SEND_METRICS` = `false`.
7. Save, then **Retry build** (or push to `main`) and watch the build log: `pnpm verify` runs, then Chromium is installed and the browser suites run, then the build, then the deploy command.

Runtime variables and secrets (only `MASTER_KEY` is required) are separate from build variables: see docs/staging.md.

## The site

The landing page and the legal pages (`apps/site`) are static files on a Cloudflare Pages project, `zorli-site`. It shares nothing with the app and the API: building or deploying it changes neither. A pull request's checks test it before it reaches `main`.

Create it once in the dashboard: **Workers & Pages** > **Create** > **Pages** > **Connect to Git**, pick this repository, and set:

- **Production branch**: `main`.
- **Framework preset**: Astro.
- **Build command**, which stops when a detail below is missing:

  ```bash
  pnpm --filter @ce/site build && pnpm --filter @ce/site check-ready
  ```

- **Build output directory**: `apps/site/dist`.
- **Root directory**: empty, so that pnpm installs from the repository's lockfile.

Under **Environment variables** add `NODE_VERSION` = `22`, `PNPM_VERSION` = the version in the root `package.json`, and:

| Variable | What it is |
| --- | --- |
| `APP_URL` | The app's address, for **Get started** and **Sign in**, such as `https://app.example.com` |
| `SITE_URL` | The site's own address, such as `https://example.com`. Optional: it adds the canonical link for search engines |
| `LEGAL_NAME` | The legal name of the company or person that runs the service |
| `LEGAL_ADDRESS` | Its postal address, on one line |
| `LEGAL_EMAIL` | A monitored mailbox for privacy, abuse and legal questions |
| `LEGAL_LAW` | Whose law governs the terms, such as `Ireland` |

These are public: they appear on the pages. Without `APP_URL` or a `LEGAL_` value the build stops and names what is missing. After changing one, build again.

Then, in the project:

- **Custom domains**: add the domain in `SITE_URL`. If you also add its `www` name, redirect `www` to it with a redirect rule, never the other way round, because the pages name `SITE_URL` as their address.
- **Settings** > **Builds**: turn preview deployments off, or every branch gets a public copy of the site. Limit builds to the paths the site is made from: `apps/site/*`, `docs/legal/*`, `docs/plan/CONSTANTS.md`, `docs/screenshots/review/*`, `packages/brand/*`, `packages/ui/*` and `pnpm-lock.yaml`.
- Leave Web Analytics off. The privacy policy says that the site uses none.

## MASTER_KEY never changes

Set `MASTER_KEY` once, before the instance first runs, and never change it afterwards (CR-048, decided in T-069). Keep a copy somewhere safe outside Cloudflare: a lost key cannot be recovered. Everything below depends on the same value:

- **Stored secrets.** The vault's per-account data keys are wrapped with `MASTER_KEY`. A different value cannot unwrap them, so every mailbox password, OAuth refresh token, provider app secret and webhook secret would have to be entered again.
- **Unsubscribe links.** The `/u/{token}` link and the `List-Unsubscribe` header in every email already sent are signed with a key derived from `MASTER_KEY`, and the tokens carry no key version. With a new value every link already sent stops working, while the law requires them to keep working. Recipients could still reply "stop" or use the mailto form, but that is not enough.
- **Open and click links.** `/o/{token}` and `/c/{token}` are signed the same way: links in sent emails stop redirecting.
- **Agent tokens** (MCP) are signed the same way: agents only have to sign in again.

If the key leaks, treat it as an incident: a person decides whether to accept broken links, and a code change (a key version in each token, keeping the old key for verifying only) must come first. Rotating the key is not supported today.

## Self-hosted instances

The settings above deploy the project's own staging Workers. A self-hosted instance deploys the same code to its own account: `node scripts/setup-cloudflare.mjs` creates the resources and writes `wrangler.self-host.jsonc` beside each `wrangler.jsonc`, and each app's `pnpm run deploy:self-host` deploys from that file. For the API it is `wrangler d1 migrations apply DB --remote --config wrangler.self-host.jsonc && wrangler deploy --config wrangler.self-host.jsonc`: pending migrations first, then the new version, exactly as staging's `deploy`. docs/self-hosting/README.md has the whole setup, including the Workers Builds settings for a self-hosted copy.

## Why these settings

- **Root directory** is the folder holding the Worker's `wrangler.jsonc`, as Cloudflare recommends for monorepos. pnpm installs the whole workspace from there, and the deploy command runs that folder's Wrangler.
- **Build command.** Each app's `verify` script runs the workspace check from the repository root (`pnpm --workspace-root run verify`): formatting, lint, type checks, unit tests, Workers tests and bundle budgets. Any failure exits non-zero and the deploy does not run. Then Playwright downloads Chromium (the build image has no browser) and the root `test:e2e` runs the browser suites of the app, `@ce/ui` and `@ce/client` (CR-030), so a UI regression stops the deploy too and "e2e on main" (CL-GATE-02) is checked by the Cloudflare build. `pnpm build` then builds that app. The browser step has not run on the Workers Builds image yet: if Chromium cannot start there for want of system libraries, the first build log shows it.
- **Watch paths.** Every app depends on the shared packages, so every commit builds every Worker. Narrowing the watch paths would let a change in a shared package skip the checks of the apps that use it.
- **Node.js and pnpm versions.** `.nvmrc` pins Node 22 for local work; `NODE_VERSION` pins it in the build, because the build reads version files from the root directory (the app folder). The pnpm version comes from the `packageManager` field in the root `package.json`, which Workers Builds reads through Corepack.
- **Telemetry** from Turborepo and Wrangler is turned off: the product sends nothing to outside services beyond those AGENTS.md allows, and its build should not either.

## What `pnpm verify` runs

From the repository root, in order, stopping at the first failure:

1. `pnpm format:check`: Prettier, check only.
2. `pnpm lint`: ESLint with the repository's rules (import boundaries, no policy literals, no skipped tests and the rest; see `packages/config/README.md`).
3. `pnpm typecheck`: `tsc` in strict mode in every package.
4. `pnpm test`: unit tests in every package, two packages at a time (`--concurrency=2`): each Vitest run already uses every core, and running all of them at once on a 4-core build machine pushed tests past their time limits.
5. `pnpm test:workers`: Workers integration tests in workerd.
6. `pnpm budget`: builds each app into a temporary folder and checks the gzip budgets from `docs/plan/CONSTANTS.md`.

## What `pnpm test:e2e` runs

From the repository root, one suite at a time (`turbo run test:e2e --concurrency=1`, never cached), stopping at the first failure:

- `@ce/app`: the app's flows in Chromium against the API under `wrangler dev` and the fake BuildBase.
- `@ce/ui`: the design system gallery (axe with colour contrast, 44px targets, focus rings, overlays, visual snapshots in both themes).
- `@ce/client`: the typed client in Chromium against a mocked API on another origin.

They need Playwright's Chromium (`pnpm --filter @ce/app exec playwright install chromium` once per machine). `pnpm verify` does not run them; the build command runs both, and gates run both (CL-GATE-02).

## Running the same checks locally

```bash
pnpm install
```

```bash
pnpm verify
```

```bash
pnpm test:e2e
```

To turn off Turborepo's telemetry on your own machine:

```bash
pnpm exec turbo telemetry disable
```
