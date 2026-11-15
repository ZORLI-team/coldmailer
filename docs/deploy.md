# Deploying with Cloudflare Workers Builds

Each Worker in this repository is a separate Workers project connected to the same Git repository (Cloudflare's monorepo setup). Every build runs `pnpm verify` first, so a lint error, type error, failing test or blown budget stops the deploy.

Variables and secrets are set by a person in the Cloudflare dashboard. Nothing in this file or the repository holds a real value.

## Build settings per Worker

Set these in the dashboard under **Workers & Pages** > *the Worker* > **Settings** > **Builds**.

| Setting | API Worker | App Worker |
| --- | --- | --- |
| Root directory | `apps/api` | `apps/app` |
| Build command | `pnpm verify && pnpm build` | `pnpm verify && pnpm build` |
| Deploy command | `pnpm run deploy` | `pnpm run deploy` |
| Production branch | `main` | `main` |
| Build watch paths | All paths (the default) | All paths (the default) |
| Build variable `NODE_VERSION` | `22` | `22` |
| Build variable `TURBO_TELEMETRY_DISABLED` | `1` | `1` |
| Build variable `WRANGLER_SEND_METRICS` | `false` | `false` |

The site Worker (`apps/site`) follows the same pattern when it arrives in the Launch phase.

The App Worker is connected once `apps/app` has its Wrangler configuration and deploy script (tasks T-019 and T-072). Until then, only the API Worker can be connected, and only after `apps/api/wrangler.jsonc` exists (task T-004).

## Why these settings

- **Root directory** is the folder holding the Worker's `wrangler.jsonc`, as Cloudflare recommends for monorepos. pnpm installs the whole workspace from there, and the deploy command runs that folder's Wrangler.
- **Build command.** Each app's `verify` script runs the workspace check from the repository root (`pnpm --workspace-root run verify`): formatting, lint, type checks, unit tests, Workers tests and bundle budgets. Any failure exits non-zero and the deploy does not run. `pnpm build` then builds that app.
- **Watch paths.** Every app depends on the shared packages, so every commit builds every Worker. Narrowing the watch paths would let a change in a shared package skip the checks of the apps that use it.
- **Node.js and pnpm versions.** `.nvmrc` pins Node 22 for local work; `NODE_VERSION` pins it in the build, because the build reads version files from the root directory (the app folder). The pnpm version comes from the `packageManager` field in the root `package.json`, which Workers Builds reads through Corepack.
- **Telemetry** from Turborepo and Wrangler is turned off: the product sends nothing to outside services beyond those AGENTS.md allows, and its build should not either.

## What `pnpm verify` runs

From the repository root, in order, stopping at the first failure:

1. `pnpm format:check`: Prettier, check only.
2. `pnpm lint`: ESLint with the repository's rules (import boundaries, no policy literals, no skipped tests and the rest; see `packages/config/README.md`).
3. `pnpm typecheck`: `tsc` in strict mode in every package.
4. `pnpm test`: unit tests in every package.
5. `pnpm test:workers`: Workers integration tests in workerd.
6. `pnpm budget`: builds each app into a temporary folder and checks the gzip budgets from `docs/plan/CONSTANTS.md`.

## Running the same checks locally

```bash
pnpm install
```

```bash
pnpm verify
```

To turn off Turborepo's telemetry on your own machine:

```bash
pnpm exec turbo telemetry disable
```
