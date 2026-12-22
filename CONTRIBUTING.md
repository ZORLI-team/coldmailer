# Contributing

Thank you for helping. This page explains how the project is built, how to set up the code, and what a pull request needs. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

The product is called Zorli (decision D-014). Its name comes from one file, `packages/brand/src/config.ts`: code reads it from `@ce/brand` and app messages say `{product}`, never the name written out. The repository, the default Cloudflare resource names and a few fixed identifiers keep the first name, `coldmailer`; the packages use the `@ce` scope.

## How the project is built

The code is built from a written plan in `docs/plan/`, one task at a time. Knowing this saves you a rejected pull request:

- `docs/plan/FEATURES.md` lists every feature and its acceptance criteria (ids like `AC-F022-3`).
- `docs/plan/TASKS.md` lists the tasks in run order, each with the files it may create and edit.
- `docs/plan/DECISIONS.md` records settled choices, including the only runtime dependencies allowed.
- `docs/plan/CONSTANTS.md` holds every policy number; code reads them from `@ce/core/constants`.
- `docs/plan/CHANGE-REQUESTS.md` is where anything outside the plan is raised: a new requirement, a file a task may not touch, a dependency, a judgment call.

Most tasks are built by AI agents working through the plan under [AGENTS.md](AGENTS.md). Its rules apply to everyone, people included.

## Ways to contribute

- **Report a bug** with the bug report form. Say what you did, what you expected and what happened, with the error code and the reference id the app shows.
- **Suggest a feature or change** with the feature request form. Anything not in the plan is decided by the maintainers and recorded as a change request before code is written.
- **Fix a bug or a docs error.** For anything small, open a pull request. For anything larger, open an issue first so we can agree on the approach.
- **Report a vulnerability** privately, as [SECURITY.md](SECURITY.md) explains. Never in a public issue.

## Proposing a change

1. Open an issue that says what you want to change and why.
2. A maintainer decides whether it fits. If it does, they add a change request to `docs/plan/CHANGE-REQUESTS.md` (the next `CR-` number) and, where needed, a task or a decision. You may also add the change request row yourself in your pull request; a maintainer confirms or closes it.
3. Build it against that change request or task, and name it in your pull request.

A pull request that adds a requirement, a runtime dependency or an outside service without an agreed change request will be asked to raise one first.

## Set up

You need Node.js 22 (see `.nvmrc`) and pnpm 10. Corepack installs the pnpm version named in `package.json`.

```bash
corepack enable
```

```bash
pnpm install
```

```bash
pnpm dev
```

`pnpm dev` applies local database migrations and starts the API, the app at <http://localhost:5173> and the fakes. Open the app and finish setup in the browser ([docs/configuration.md](docs/configuration.md)). `pnpm seed:demo` fills the local database with example data.

Local development needs no Cloudflare account and no real keys. Everything runs against Cloudflare's local simulator and the fakes in `@ce/testing`. Local `.dev.vars` files hold fake values only.

## Rules the code follows

The full list is in [AGENTS.md](AGENTS.md) and `docs/plan/CHECKLISTS.md`. The ones people trip on most:

- Follow the layout and import rules in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); `pnpm lint` enforces them.
- Add new files and touch existing ones only at extension points (routes, event handlers, adapters, model providers, MCP tools, settings sections, nav items, schema index). No drive-by refactors: note them in a change request instead.
- Migrations are append-only. Events never change meaning; add a new version. The API only grows.
- No `any`, no disabled lint rule without the decision that allows it, no `TODO` without a task id, no policy number as a literal.
- Call provider APIs only in `packages/adapters`, and query D1 only through the scoped repository.
- Use only the design system's colours, sizes, fonts and icons, and its voice rules: sentence case, plain words, no hype (`design/system/README.md`).
- Never put secrets, tokens or email bodies in code, logs, test snapshots or commits.

## Tests

Write tests first. A test that covers an acceptance criterion starts with its id, for example `it("AC-F022-3 sends replies in the same Gmail thread", ...)`.

Before you open a pull request, run:

```bash
pnpm verify
```

It runs formatting, lint, type checks, unit tests, Workers tests and bundle budgets, and must be green. If you changed anything a person sees, also run the browser tests (install Chromium once with `pnpm --filter @ce/app exec playwright install chromium`):

```bash
pnpm test:e2e
```

Never weaken, skip or delete a failing test to get green.

## Screenshots

For any change to the interface, attach screenshots to the pull request at 375, 834 and 1280 px wide, in light and dark. `pnpm screenshots` saves every app screen to `docs/screenshots/`; commit updated images when a screen you changed is among them.

## Branches and commits

- Branch from `main`; never push to `main` directly.
- Keep one task or change request per pull request.
- Commit messages start with the task or change request they belong to, for example `T-042: stop sequences on reply` or `CR-115: open-source files`. Add a `Features: F-0yy` trailer when the commit completes or changes a feature.
- Update `CHANGELOG.md` under "Unreleased" for anything a user or self-hoster would notice, including any new resource, permission or console step.
- Update the docs your change affects in the same pull request.

## Licence of contributions

By contributing, you agree that your contribution is licensed under the licence of the folder it lands in: GNU AGPL-3.0 for most of the repository ([LICENSE](LICENSE)), MIT for `packages/client` ([packages/client/LICENSE](packages/client/LICENSE)).
