# AGENTS.md: how to build Zorli

You are building this product one task at a time from the plan in `docs/plan/`. Work on exactly one task per session. Do not invent requirements: anything not in the plan is a change request.

## Read before your first task

1. `AGENTS.md` (this file).
2. `docs/PRD.md`: what we are building and why.
3. `docs/ARCHITECTURE.md`: how the code is organised; every task follows these patterns.
4. `docs/REFERENCE.md`: behaviour tables (sync, tokens, triage, drafting context, approval, visibility, unsubscribe, tracking).
5. `docs/plan/DECISIONS.md`: settled choices and the allowed dependencies.
6. `docs/plan/CONSTANTS.md`: every policy number. Code reads them from `@ce/core/constants`, never as literals.
7. `docs/plan/CHECKLISTS.md`: the checks tasks must pass.
8. `docs/SOURCES.md`: the exact commits of outside code, fonts and icons you may copy from.
9. `design/system/`: the Cold Email System design system (tokens, components, rules, logos, fonts, icons, the shadcn mapping). `design/screens/`: layout references. The design system wins where they differ.
10. `node_modules/@buildbase/sdk/AGENTS.md` and its `docs/`, once installed: the BuildBase SDK's own rules, which override your memory of it.

## The task loop

1. Open `docs/plan/TASKS.md`. Take the first task whose status is `todo`, whose dependencies are all `done`, and whose phase gate is approved. If none, stop and say so.
2. Read that task, every feature it lists in `docs/plan/FEATURES.md`, and the checklists it names.
3. Set its status to `in progress` and commit that line on its own.
4. Plan the change: the files you will create (they must match "Creates") and the existing files you will edit (they must match "May edit" or the always-editable list). If you need anything else, add a row to `docs/plan/CHANGE-REQUESTS.md`, set the status to `blocked` with the reason, and stop.
5. Write tests first. Each acceptance criterion this task covers gets at least one test whose name starts with its id, for example `it("AC-F022-3 sends replies in the same Gmail thread", ...)`. A task that "Completes" a feature must leave every criterion of that feature tested.
6. Implement until the tests pass.
7. Run `pnpm verify` (lint, typecheck, unit tests, Workers tests, budgets) until it is green. If the same failure survives three honest attempts, mark the task `blocked` with the error.
8. Walk each named checklist and write the results under the task's "Evidence".
9. Tick every "Done when" box that is true, add evidence (test names, checklist ids), and set the status to `done`. Never tick a box that is not true.
10. Commit once: `T-0xx: <task title>`, with a `Features: F-0yy` trailer, including the updated `TASKS.md`.
11. End the session. The next task starts in a new session with a clean context.

## Gates

Gate tasks (T-020, T-042, T-055, T-070) end a phase. Walk checklist CL-GATE, write `docs/gates/G<n>.md` (what was built, demo steps on staging, checklist results, open change requests, risks), set the gate to `in review`, and stop. Only a person sets a gate to `done`, by writing "Approved by <name> on <date>" under it. The next phase stays closed until then.

## Secrets and environments

- Variables and secrets live in Cloudflare, set by a person in the dashboard (Workers variables and secrets, and the build settings of Workers Builds). You never see them, never ask for them, and never write a real value into code, docs, tests or commits.
- When a task needs a new variable or secret, add its name and purpose to `docs/staging.md` and raise a change request so a person sets it.
- Cloudflare resources (decision D-020): when a task creates or configures Cloudflare resources, pass the owner's token from the `CLF_ADMIN_TOKEN` environment variable to Wrangler for that command only, for example `CLOUDFLARE_API_TOKEN="$CLF_ADMIN_TOKEN" pnpm --filter @ce/api exec wrangler d1 list`. Never print, log or store the token, and never write it into code, docs, tests or commits. Create only what the task names; never delete or change a resource you did not create in that task. If the variable is missing, mark the task `blocked`.
- Build and test everything against the fakes in `@ce/testing` and Cloudflare's local simulator. Local `.dev.vars` files hold fake values only. The product calls no AI model (CR-186); do not add one.
- Staging runs on workers.dev (decision D-019); never email a real prospect from staging.

## Forward development

- Add new files; touch old ones only at extension points (the registries in `docs/ARCHITECTURE.md`): routes, event handlers, adapters, MCP tools, settings sections, nav items, DB schema index.
- Migrations are append-only. Events never change meaning (add a new version). The API only grows. Shared packages change by adding exports, not by changing signatures.
- No drive-by refactors: note improvements in `CHANGE-REQUESTS.md` and leave the code alone.

## Never

- Use an outside service that is not allowed (below), or add a runtime dependency that `DECISIONS.md` does not allow.
- Put secrets, tokens or email bodies in code, logs, test snapshots or commits.
- Edit an applied migration, weaken or skip a test, or delete a failing one.
- Use `any`, disable a lint rule without naming the decision that allows it, or leave a TODO without a task id.
- Write a policy number as a literal; add it to `CONSTANTS.md` and the constants module together.
- Call a provider's SDK outside `packages/adapters`, or query D1 outside the scoped repository.
- Use colours, sizes, fonts or icons outside the design system.
- Edit `data/eval/` outside `data/eval/synthetic/`.
- Set a gate to `done`.

## Allowed outside services

Cloudflare for everything the product runs on; BuildBase for sign-in, workspaces, roles, billing, credits, notifications and agent sign-in; the user's own mail providers (Google, any SMTP or IMAP host); the user's own scheduling tool (Cal.com or Calendly, D-026), off until they connect it; the NordSpam domain blocklist, asked by DNS for a sending domain's name only (D-029); and the AI agents people connect themselves, which call us. Nothing else: no analytics, error trackers, outside CDNs, font services, queues, databases or storage.

## Definition of done

- Every acceptance criterion the task covers has a passing test named with its id.
- `pnpm verify` is green, and the Cloudflare build would pass.
- Every named checklist passes, with results in the evidence.
- Only allowed files changed; no literal policy numbers, no `any`, no unregistered events, no unscoped queries.
- `TASKS.md` updated in the same commit.
