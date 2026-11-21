# Tasks

Work through these in order, one task per Claude Code session. Take the first task whose status is `todo`, whose dependencies are all `done`, and whose phase gate (the previous phase's gate task) a person has approved.

**Status values:** `todo`, `in progress`, `blocked` (say why, and add an entry to `CHANGE-REQUESTS.md`), `in review` (gates only), `done`. Update the status, ticks and evidence in the same commit as the task's code. Only a person changes a gate to `done`, by writing "Approved by <name> on <date>" under it.

**File rules:** create only the files under "Creates"; edit existing files only if they are listed under "May edit" or in the always-editable list below. Anything else is a change request.

Always editable: `docs/plan/TASKS.md`, `docs/plan/CHANGE-REQUESTS.md`, `docs/plan/CONSTANTS.md`, `packages/core/src/constants/index.ts`, `packages/db/migrations/<new file only>`, `packages/db/migrations/meta/**` (drizzle-kit's journal and snapshots: append entries and add new snapshot files only, CR-013), `apps/*/package.json` and `packages/*/package.json` (only to add scripts, and dependencies that D-018 allows, CR-002), `apps/api/openapi.json`, `packages/client/src/generated/**`, `apps/app/src/messages/en.json`, `CHANGELOG.md`, `pnpm-lock.yaml`, `.gitignore`, `data/eval/synthetic/**`, `docs/screenshots/**`.

## P0 Foundation (weeks 1-2), gate T-020

### T-001 Scaffold the monorepo

**Status:** done

Kind: setup. Size: S. Features: F-001. Depends on: none.

Create the pnpm and Turborepo workspace, shared configs with import-boundary lint rules, and the Cloudflare build settings.

Steps:

1. Root package.json with the scripts named in AGENTS.md; pnpm-workspace.yaml; turbo.json.
2. packages/config: strict tsconfig base, eslint config with boundary rules from docs/ARCHITECTURE.md, prettier.
3. Empty apps/app, apps/api, packages/* folders with package.json and README stubs.
4. docs/deploy.md: Cloudflare Workers Builds settings per app (build command `pnpm verify && pnpm build`, deploy command, root folder); .nvmrc set to 22.

Creates: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `packages/config/**`, `docs/deploy.md`, `.nvmrc`, `apps/*/package.json`, `packages/*/package.json`

May edit: `README.md`

Checklists: CL-CODE, CL-ARCH.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- `pnpm verify` green on 2026-11-15: format check, lint, typecheck (9 packages), unit tests (209 in `packages/config`, none yet elsewhere), Workers tests (skipped until `apps/api/wrangler.jsonc` exists, T-004), budgets (skipped until each app has a build config). A throwaway Worker with a test, added and removed during the task, passed `test:workers`, `typecheck` and `budget` (1 KB of 3072 KB).
- AC-F001-2: `packages/config/test/import-boundaries.test.js`, 25 allowed and 33 forbidden imports (`AC-F001-2 allows ...`, `AC-F001-2 fails when ...`), plus `AC-F001-2 pnpm lint's real configuration fails on a forbidden edge` and `... passes an allowed edge`.
- AC-F001-3: `packages/config/test/verify.test.js` (`AC-F001-3 pnpm verify runs format, lint, typecheck, unit tests, Workers tests and budgets, stopping at the first failure`, `AC-F001-3 docs/deploy.md sets every Worker's build command to verify before build`, and three more). The Workers Builds settings themselves are entered by a person from `docs/deploy.md`.
- AC-F001-4: `packages/config/test/typescript.test.js` (`AC-F001-4 <package> type-checks in strict mode with noUncheckedIndexedAccess` for all 9 packages, `AC-F001-4 an unchecked index access fails type checking`, `AC-F001-4 an implicit any fails type checking`).
- AC-F001-1 is not covered here: it needs the API (T-004) and the app (T-019); see CR-004.
- Lint rules for later checklists, each with RuleTester cases: CL-CODE-02, CL-CODE-03, CL-CODE-07, CL-CODE-08, CL-TEST-05, CL-UI-01, CL-UI-07 (`packages/config/test/code-rules.test.js`, `policy-rules.test.js`, `ui-rules.test.js`); rule wiring by path in `config.test.js`. Map of rule to checklist in `packages/config/README.md`.
- CL-CODE: 01 pass (`pnpm typecheck`; config is checked JavaScript with `checkJs`). 02 pass (`pnpm lint`, no disable comments). 03 pass: tooling reads `FILE_MAX_LINES`, `API_BUNDLE_MAX_KB` and `APP_INITIAL_JS_MAX_KB` from `docs/plan/CONSTANTS.md` (`@ce/core/constants` arrives with T-005); the 90% line threshold in `packages/core`'s test script comes from CL-TEST-04, not CONSTANTS.md. 04 n/a (no HTTP, queue, webhook, adapter or model boundaries yet). 05 n/a for tooling (AppError arrives with T-005); no swallowed errors. 06 pass (no `console`; tools write to stdout and stderr). 07 pass (largest file 253 lines; kebab-case enforced). 08 pass. 09 pass: `test/dependencies.test.js` checks every package against D-018; runtime dependencies added are `@buildbase/sdk` ~1.2.0, `hono`, `@hono/zod-openapi`, `zod`, `postal-mime`, `drizzle-orm`.
- CL-ARCH: 01 pass (boundary rule, AC-F001-2 tests). 02 pass with CR-001 (package-level README, tsconfig and Workers test config created beyond the Creates list); edited `README.md` (allowed) and always-editable files only. 03 n/a. 04 pass (provider SDKs restricted to `packages/adapters` by lint). 05 partial: Drizzle restricted to `packages/db` by lint; the scoped repository and its integration test arrive with T-006. 06, 07, 08 n/a (no events, mailbox work or API yet).
- Change requests raised: CR-001 to CR-005. `@cloudflare/vitest-pool-workers` is deprecated, so the renamed `@cloudflare/vitest-plugin` is used (CR-003).

### T-076 Staging infrastructure on Cloudflare

**Status:** done

Kind: setup. Size: S. Features: F-007, F-005. Depends on: T-001.

Create the staging resources the API Worker will bind to, up front, with the owner's Cloudflare token (decision D-020), and record their names and ids for T-008, T-009 and T-072.

Steps:

1. Check the token with `wrangler whoami` (passed as `CLOUDFLARE_API_TOKEN` from `CLF_ADMIN_TOKEN`, never printed). Confirm the account is on the Workers Paid plan (Queues and Workflows need it) and note its workers.dev subdomain.
2. List what already exists, then create only what is missing: D1 database `coldmailer-staging`; R2 bucket `coldmailer-staging`; KV namespace `coldmailer-staging-cache`; Queues `coldmailer-staging-mail`, `-ai`, `-send`, `-research`, `-tracking`, `-delivery`, `-system` (the topics in F-005) and `coldmailer-staging-dead-letters`. If a name is taken by something this task did not create, leave it alone, raise a change request and mark the task blocked.
3. Write docs/infrastructure.md: for each resource its name, kind, id and the binding name proposed for T-008 and T-009; the account's workers.dev subdomain; and the Wrangler commands that recreate everything for a self-hoster. Ids are not secrets; the token never appears.

Creates: `docs/infrastructure.md`

May edit: only always-editable files

Checklists: CL-SEC.

Done when:

- [x] implemented
- [x] documented
- [x] checklist passed

Evidence:

- 2026-11-15, step 1: `wrangler whoami` with the token passed as `CLOUDFLARE_API_TOKEN` (never printed) shows account ZORLI (`be03b15210dc28a9c12d2cf3f5b11b1c`). workers.dev subdomain `zorli`. `GET /accounts/{id}/subscriptions` returns an empty list, so Workers Paid is not confirmed (CR-007).
- Step 2: before creating, the account had no D1 databases, KV namespaces or Queues, and R2 refused to list (not enabled). Created D1 `coldmailer-staging`, KV `coldmailer-staging-cache`, and Queues `coldmailer-staging-mail`, `-ai`, `-send`, `-research`, `-tracking`, `-delivery`, `-system` and `coldmailer-staging-dead-letters`. R2 bucket `coldmailer-staging` not created: R2 is not enabled (CR-007). A resumed T-076 session should treat these resources as created by this task.
- Step 3: docs/infrastructure.md lists every resource with kind, id, proposed binding and status, the subdomain, and the Wrangler commands to recreate them.
- Resumed 2026-11-15 after the owner enabled R2 and Workers Paid: `GET /accounts/{id}/subscriptions` now lists `workers_paid` and `r2_paid`; R2 listed no buckets, so R2 bucket `coldmailer-staging` was created. CR-007 closed. Every resource in step 2 now exists and is recorded in docs/infrastructure.md.
- CL-SEC: 01 n/a (no routes). 02 pass: the token was only passed to Wrangler and curl through the environment and never printed; it appears in no file, and `git diff` holds only names and ids. 03, 04, 05 n/a. 06 pass: calls went only to the Cloudflare API.

### T-002 Start plan tracking

**Status:** done

Kind: docs. Size: S. Features: F-002. Depends on: T-001. Completes: F-002.

Begin recording progress in docs/plan/TASKS.md and open the change-request log.

Steps:

1. Mark T-001 done in TASKS.md with its evidence.
2. Create docs/plan/CHANGE-REQUESTS.md from the template at the top of TASKS.md if it is missing.

Creates: nothing new

May edit: only always-editable files

Checklists: CL-DOCS.

Done when:

- [x] documented
- [x] checklist passed

Evidence:

- Step 1: T-001 was already marked done with its evidence (commit 146f521); checked against the rules below and left as it is.
- Step 2: docs/plan/CHANGE-REQUESTS.md already exists (opened by T-001, CR-001 to CR-007); TASKS.md has no separate template, so nothing was created.
- `packages/config/test/plan-tracking.test.js` checks TASKS.md and CHANGE-REQUESTS.md on every `pnpm verify`, with fixture cases for each rule (CR-008 records the file):
  - AC-F002-1: `AC-F002-1 every task in docs/plan/TASKS.md shows one of the five statuses`, `AC-F002-1 rejects an unknown status, and in review on a task that is not a gate`, `AC-F002-1 every task commit updates docs/plan/TASKS.md in the same commit` (every `T-0xx: <title>` commit in git history, status-only commits excepted).
  - AC-F002-2: `AC-F002-2 a done task has every check ticked and evidence naming each of its checklists`, `AC-F002-2 a task starts only after its dependencies are done`.
  - AC-F002-3: `AC-F002-3 a blocked task names an open change request raised for it`.
  - AC-F002-4: `AC-F002-4 a gate is done, or ticks human approved, only under a person's written approval` ("Approved by <name> on <YYYY-MM-DD>"), `AC-F002-4 the next phase stays closed until its gate is approved`.
  - The real plan passes all rules: `AC-F002-1 AC-F002-2 AC-F002-3 AC-F002-4 docs/plan/TASKS.md keeps every tracking rule today`.
- `pnpm verify` green on 2026-11-15.
- CL-DOCS: 01 pass (TASKS.md and CHANGE-REQUESTS.md read without the code; the rules are spelled out at the top of TASKS.md and in AGENTS.md). 02 n/a (no new commands in docs). 03 n/a (no user-visible change, so no CHANGELOG.md entry).
- The acceptance-criterion boxes in docs/plan/FEATURES.md stay unticked: that file is not editable by this task (as with T-001).

### T-003 Testing package and fake BuildBase

**Status:** done

Kind: test. Size: M. Features: F-001, F-011. Depends on: T-001. Completes: F-001.

Create @ce/testing with a fake BuildBase server (auth code exchange, profile, permissions, token exchange, webhooks signer, notifications, credits, collections) and a fake model server.

Steps:

1. Fakes are Hono apps runnable in-process and on a local port.
2. Shared vitest-pool-workers config.
3. Seed helpers for workspaces and members.

Creates: `packages/testing/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-TEST.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- `pnpm verify` green on 2026-11-15: 26 tests in `packages/testing` (94.9% lines), 218 in `packages/config`; Workers tests and budgets still skipped until T-004 adds `apps/api/wrangler.jsonc`.
- Step 1: `createFakeBuildBase()` and `createFakeModelServer()` are Hono apps used in-process (`fake.fetch`, passed as the SDK's `fetch`) and on local ports (`serveFakes()`, `pnpm dev`). The BuildBase fake is proven against the real `@buildbase/sdk` 1.2 (dev dependency of `@ce/testing` only): hosted sign-in and code exchange, profile, sign-out, 401 for revoked or expired sessions (`test/buildbase-sign-in.test.ts`); `permissions.check`/`resolve` from roles and custom permissions, members, notifications, credits reserve/settle/release/expiry with the SDK's refusal codes, and Collections through `createServerClient` (`test/buildbase-workspaces.test.ts`); webhook deliveries that `verifyWebhookSignature` and `parseWebhookEvent` accept and that fail on a changed body, secret or age (`test/webhooks.test.ts`). The model fake answers OpenAI-compatible chat and embeddings, also on AI Gateway's `/compat/` paths, with scripted replies and failures (`test/models.test.ts`).
- Step 2: `@ce/testing/vitest` exports `workersTestConfig()` (`@cloudflare/vitest-plugin`, CR-003). `apps/api/vitest.workers.config.ts` keeps its own copy until a task may edit it (CR-010).
- Step 3: `seedWorkspace()` and `seedDemo()` in `@ce/testing/seed`, deterministic 24-hex ids and `FakeClock` (`test/seed-and-serve.test.ts`).
- AC-F001-1, the fakes' part only: `AC-F001-1 pnpm dev starts the fakes on local ports with no outside accounts` (spawns `pnpm run dev`, checks both fakes and a hosted sign-in over HTTP) and `AC-F001-1 the root pnpm dev runs the fakes' dev task alongside the apps` (`test/dev.test.ts`). The app and API parts cannot pass yet: `apps/api` has no Worker until T-004 and `apps/app` none until T-019. So F-001 is not complete despite "Completes: F-001"; CR-004 stays open for a person to move that criterion. AC-F001-2, -3 and -4 were tested by T-001.
- The service-session exchange ("org-token exchange" in AC-F011-3) is not documented by the SDK 1.2; the fake's `POST /api/v1/auth/service-session` is an assumption for T-004 to confirm (CR-009, `packages/testing/README.md`).
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: the fakes' own numbers (fake token lifetime, default hold time, starting credits, ports) are fixtures in `src/fixtures/buildbase.ts`, not product policy. 04 pass: every request body the fakes read is parsed with zod. 05 n/a for the fakes (AppError arrives with T-005); they answer BuildBase-shaped HTTP refusals, and `addMember` throws a plain Error only when a test seeds a missing workspace. 06 pass (no `console`; `pnpm dev` writes to stdout). 07 pass (largest file 215 lines, kebab-case). 08 pass. 09 pass: runtime dependencies `hono`, `zod` (D-018); `@buildbase/sdk`, `@hono/node-server`, `@cloudflare/vitest-plugin` and `@types/node` are dev-only.
- CL-TEST: 01 pass (AC-F001-1 tests above; F-011's criteria belong to T-014 and use these fakes). 02 pass: no real provider calls, `FakeClock` and sequential ids. 03 n/a (no adapters). 04 n/a for the 90% core threshold; `@ce/testing` is at 94.9% lines. 05 pass (no skipped or weakened tests).

### T-004 Prove BuildBase SDK 1.2 on Workers

**Status:** done

Kind: spike. Size: S. Features: F-007, F-011, F-049. Depends on: T-003.

Before building on it, prove the SDK's server client, sign-in exchange and MCP fetch adapter run in workerd.

Steps:

1. Minimal Hono Worker in apps/api with nodejs_compat, following the pinned hono example in docs/SOURCES.md.
2. Sign-in code exchange and profile call against the fake BuildBase.
3. createMcpHandler().fetch answering tools/list with one hello tool, following the pinned MCP starter in docs/SOURCES.md.
4. Write docs/spikes/sdk-on-workers.md: what worked, gaps, workarounds.

Creates: `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/spike/**`, `docs/spikes/sdk-on-workers.md`

May edit: only always-editable files

Checklists: CL-CODE.

Done when:

- [x] implemented
- [x] documented
- [x] checklist passed

Evidence:

- `pnpm verify` green on 2026-11-15: Workers tests now run (13 in `apps/api/src/spike/*.test.ts`, inside workerd), and the budget now builds the API Worker: 208 KB gzip of 3072 KB.
- Step 1: `apps/api/wrangler.jsonc` (`coldmailer-api`, `compatibility_date` 2026-11-01, `nodejs_compat`) and a Hono app in `apps/api/src/index.ts` mounting the spike. Also checked with `wrangler dev` and the fakes from `pnpm --filter @ce/testing dev` (throwaway `.dev.vars` of fake values, deleted): a sign-in through the fake hosted page, then `POST /spike/auth/verify` answered 200 with the profile and the cookie.
- Step 2: `src/spike/sign-in.ts`, tests `AC-F011-1 (spike) swaps the hosted sign-in code for a session and sets an HttpOnly, Secure, SameSite=Lax cookie`, `AC-F011-1 (spike) refuses a code that was already used, unknown, or swapped with the wrong client secret`, `AC-F011-2 (spike) a 401 from BuildBase for a revoked session reads as signed out`, plus the 400 and 503 cases and `runs inside workerd, not Node`. The server content client (`createServerClient`) reads a Collection in workerd (`content.test.ts`). F-011's criteria stay T-014's to complete.
- Step 3: `src/spike/mcp.ts` (`createAgentStack`, so `createMcpHandler(...).fetch`), tests `AC-F049-1 (spike) createMcpHandler().fetch answers tools/list with the hello tool for an agent-stack token`, `... runs the hello tool`, `... a built-in tool runs the SDK's BuildBase client in workerd under the granting person's session`, `... answers 401 with the RFC 9728 challenge without a token, and serves the protected-resource metadata`, `... refuses a token signed with another secret`. F-049 stays T-063's to complete.
- Step 4: `docs/spikes/sdk-on-workers.md`: what worked, six gaps with workarounds, what changed from the pinned 0.0.x examples, and notes for T-008, T-014, T-015 and T-063.
- Change requests: CR-011 raised (the root `@buildbase/sdk` entry, home of `BuildBase()`, `AuthApi` and `verifyWebhookSignature`, is forbidden in `apps/api` by lint; blocks T-014 and T-015 if unanswered). CR-009 answered as far as the SDK goes: 1.2 documents no service-session exchange, so the fake's route stays an assumption for a person to settle with BuildBase. CR-010 not needed.
- Not changed, outside this task's files: `apps/api/README.md` still says T-004 adds `wrangler.jsonc`.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables; the spike imports only `@buildbase/sdk/server` and `/mcp`, which the boundary rule allows in `src/spike/`). 03 pass (no policy numbers; the cookie is a session cookie with no lifetime, the agent token uses the SDK's default lifetime). 04 pass: the request body, the variables and BuildBase's exchange and profile answers are parsed with zod; MCP tool input by the SDK from the zod schema. 05 n/a for the spike (AppError arrives with T-005): failures answer JSON error codes, nothing is thrown as a string or swallowed; the SDK's own errors propagate. 06 pass (no `console`; nothing logged). 07 pass (largest file 122 lines, kebab-case). 08 pass. 09 pass: no new dependencies (`@buildbase/sdk`, `hono`, `zod` were already in `apps/api`, D-018).

### T-005 Core primitives

**Status:** done

Kind: backend. Size: S. Features: F-003. Depends on: T-002. Completes: F-003.

Constants (generated), AppError with failure kinds, prefixed ULIDs, the masking logger and zod helpers.

Steps:

1. Write packages/core/src/constants/index.ts from docs/plan/CONSTANTS.md, with a unit test that fails if any value differs.
2. AppError, isRetryable, error codes registry.
3. newId(prefix) with the prefix list from docs/ARCHITECTURE.md.
4. Logger with correlation id field and masking.

Creates: `packages/core/src/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: 40 unit tests in `packages/core` (99.5% lines), 18 Workers tests in `apps/api` (5 new), budget 208 KB gzip of 3072 KB.
- Step 1: `packages/core/src/constants/` (`table.ts` holds every row of docs/plan/CONSTANTS.md with value, unit and scope in the same order; `index.ts` exports each by name). Values are typed `Measured<unit>` (a plain number or string at runtime, frozen), so the unit is in the type where the name lacks it; lists are branded as a whole so `.includes(string)` still works. `constants.test.ts` reads CONSTANTS.md through Vite's `import.meta.glob` (raw text) and fails if a name, value, unit, scope or order differs, or if an extra constant is exported: `AC-F003-1 exports every value in docs/plan/CONSTANTS.md, and nothing else`, `AC-F003-1 records each constant's documented unit and scope, in the documented order`, `AC-F003-1 carries the unit in each constant's name or type`, `AC-F003-1 cannot be changed at runtime`. Checked by changing a value: two tests fail.
- Step 2: `src/errors/`: `AppError(errorCode, { details, message, cause })` takes `kind` and HTTP `status` from the registered code; details are flat primitives, masked and frozen; `toJSON()` leaves out cause and stack. `defineErrorCode` is the registry (dotted snake_case, each code once) with `findErrorCode`/`listErrorCodes`; shared codes in `CORE_ERRORS`. `isRetryable`, `failureKindOf`, `toAppError`. Judgment call: a thrown value that is not an AppError counts as `internal.unexpected`, retryable, so unknown faults are retried and then dead-lettered. Tests `AC-F003-2 ...` in `errors.test.ts` (6).
- Step 3: `src/ids/`: `newId(prefix)` with the 18 prefixes of docs/ARCHITECTURE.md, monotonic ULIDs (no dependency; Workers `crypto.getRandomValues`), `createIdFactory({ now, random })` for deterministic tests, `isId`, `parseId`, `idSchema` (zod), `idTime`. Tests `AC-F003-3 ...` in `ids.test.ts` (5) and workerd.
- Step 4: `src/logger/` and `src/masking/`: `createLogger({ correlationId, level, fields, sink, now })` writes one JSON line per call (`time`, `level`, `msg`, `correlationId`, fields; fields cannot overwrite those four) to the console method of its level; `child()` adds fields. Masking: email addresses become `j***@domain`, text under secret field names is redacted (numbers such as token counts kept), Bearer/Basic credentials, JWTs, `sk-`/`ya29.`/`xox*-` keys and `<org>:<secret>` tokens are redacted anywhere; errors are flattened with masked message, stack and cause; cycles cut. Tests `AC-F003-4 ...` in `logger.test.ts` (5) and `masking.test.ts` (3).
- Zod helpers: `src/validation/` `parseWith`/`parseWithAsync` throw `validation.invalid_input` (or a given code, such as poison `event.malformed_message` for queues) with issue paths and codes, never input values.
- Integration: `apps/api/test/core-primitives.test.ts` runs the constants, AppError, `newId` and the default console logger inside workerd (`AC-F003-1`..`AC-F003-4` workerd tests). That file is outside T-005's Creates list: CR-012 (non-blocking).
- Not changed, outside this task's files: `packages/core/README.md` still says T-005 adds these modules; FEATURES.md ticks are left to a person.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions; host globals reached through typed `globalThis` casts because `@ce/core` has no runtime types). 02 pass (`pnpm lint`, no disables). 03 pass: policy numbers only in `src/constants/` (lint exempt there); other numbers are encoding facts (ULID lengths, base 32). 04 pass: `parseWith` and `idSchema` are the boundary helpers; core reads no outside input itself. 05 pass: every throw is an AppError with a registered code; nothing swallowed. 06 pass: the logger is the only console writer (exempt by lint), and it masks. 07 pass (largest file 149 lines, kebab-case). 08 pass. 09 pass: only `zod` (D-018), already a dependency.
- CL-ARCH: 01 pass (core imports nothing internal; lint). 02 pass: new code in `packages/core/src/<module>/`; one file outside Creates under CR-012. 03 pass: error codes and id prefixes are registries (`defineErrorCode`, `ID_PREFIXES`). 04 pass (no provider calls). 05 n/a (no D1). 06 n/a (no state changes). 07 n/a. 08 pass (only new exports).
- CL-TEST: 01 pass (all four AC-F003 criteria have tests named with their ids; F-003 complete). 02 pass: deterministic clock and randomness through `createIdFactory`, a fixed `now` for the logger; `@ce/core` may not import `@ce/testing`, so tests use small inline clocks. 03 n/a. 04 pass (99.5% lines, threshold 90%). 05 pass (nothing skipped or weakened).
- CL-SEC: 01 n/a (no routes). 02 pass: no secrets; test values are fakes. 03 n/a (no webhooks). 04 pass: error details and log lines mask untrusted text; nothing executed. 05 n/a. 06 pass (no outside calls).

### T-006 Data layer

**Status:** done

Kind: backend. Size: M. Features: F-004, F-008. Depends on: T-005. Completes: F-004.

Drizzle on D1, base tables, the workspace-scoped repository and unit of work, migration 0001.

Steps:

1. Schema files: settings, audit_log, outbox_events, processed_events, dead_letters, vault_entries, data_keys.
2. db.forWorkspace(id) and a unit of work that batches state changes with outbox rows.
3. Lint rule blocking the raw client outside packages/db; a `pnpm verify` check that existing migrations are unchanged.

Creates: `packages/db/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `packages/db` 29 unit tests (94% lines, threshold 80%) and 8 Workers tests on local D1; `apps/api` 18 Workers tests; budget 208 KB gzip of 3072 KB.
- Step 1: `packages/db/src/schema/` has one file per table (`settings`, `audit_log`, `outbox_events`, `processed_events`, `dead_letters`, `vault_entries`, `data_keys`), registered in `schema/index.ts`. Every table has `workspace_id`, `created_at`, `updated_at` (`columns.ts`) and an index starting with `workspace_id`. Judgment call: `workspace_id` is null for instance-wide rows (instance settings and secrets, platform events), with partial unique indexes for the instance rows; `db.forInstance()` scopes to them. Migration `packages/db/migrations/0001_base.sql` generated by drizzle-kit (renumbered from drizzle-kit's 0000 to the plan's 0001, journal idx 1, so drizzle-kit's next file is 0002; `drizzle-kit check` passes).
- Step 2: `createDatabase(env.DB)` (`src/repository/database.ts`) returns only `forWorkspace(id)` (parses a `ws_` id), `forInstance()` and `batch()`. `ScopedRepository` builds `select`/`insert`/`update`/`delete`; every read, update and delete gets the workspace filter, inserts get the scope's workspace and timestamps, and updates can never change `workspace_id` or `created_at`. Queries are typed without `where`, and `batch()` refuses any query its repositories did not build (`db.unscoped_query`). `scoped.unitOfWork()` collects changes, `emit(event)` parses the envelope fields (zod), refuses another workspace's event (`db.scope_mismatch`) and runs an optional `validateEvent` hook for the catalog (T-009), and `commit()` runs everything as one D1 batch; constraint failures become `resource.conflict`, others `db.write_failed` (retryable). Tests: `AC-F004-1 ...` (6 unit in `test/repository.test.ts`, 3 on local D1 in `test/workers/scoping.test.ts`), `AC-F004-3 ...` (7 unit in `test/repository.test.ts` and `test/unit-of-work.test.ts`, 2 on local D1 in `test/workers/unit-of-work.test.ts`, including a failed batch that leaves neither the state change nor the outbox row).
- Step 3: the lint rule already existed (`drizzle-orm`/`drizzle-kit` restricted to `packages/db/` in `packages/config/eslint/graph.js`, T-001); `test/raw-client-lint.test.js` runs the real ESLint config: `AC-F004-2 lint blocks importing it in ...` (5 cases), `AC-F004-2 lint allows it inside packages/db only`, plus `AC-F004-2 hands out scoped helpers only, never the raw Drizzle client`. Migration guard: `src/migrations/guard.ts` checks each `migrations/*.sql` against its SHA-256 lock in `migrations/locks/` (written once by `scripts/lock-migrations.js`, run by `pnpm --filter @ce/db db:generate`), plus numbering and drizzle-kit's journal; `test/migrations.test.ts` runs it in `pnpm test`: `AC-F004-4 accepts the committed migrations, starting at 0001`, `AC-F004-4 fails when an existing migration is edited`, and two more. Checked by hand: appending a line to `0001_base.sql` fails `pnpm test`. `AC-F004-4 apply cleanly from an empty database, once` applies the migrations to an empty local D1.
- F-004 complete: AC-F004-1..4 all have tests. F-008 gets its tables only (`vault_entries`, `data_keys`); its criteria are T-011's. FEATURES.md ticks are left to a person.
- Files: everything is under `packages/db/**` (Creates), including the existing `package.json` (added `zod`, `test:workers`, `db:generate`, dev-only `@cloudflare/vitest-plugin` and `eslint`), `tsconfig.json` and `README.md`; plus `pnpm-lock.yaml`. Raised CR-013 (drizzle-kit rewrites `migrations/meta/_journal.json`), CR-014 (no id prefix for audit, dead-letter, vault and setting rows) and CR-015 (raw D1 binding use is not lint-blocked).
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions; casts only where Drizzle's generic builders meet the scoped types). 02 pass (`pnpm lint`, no disables). 03 pass (no policy numbers; the only numbers are encoding facts). 04 pass: emitted events are parsed with zod; ids with `parseId`. 05 pass: every throw is an AppError with a registered code (`db.*` in `src/repository/errors.ts`); D1 failures are wrapped, not swallowed. 06 pass (no logging). 07 pass (largest file 134 lines, kebab-case). 08 pass. 09 pass: `zod` and `drizzle-orm` only (D-018); drizzle-kit, eslint and the Workers test plugin are dev-only.
- CL-ARCH: 01 pass (db imports only `@ce/core`; lint). 02 pass (all new code in `packages/db`). 03 pass: schema registry `src/schema/index.ts`, migrations folder, `validateEvent` hook for the catalog. 04 n/a. 05 pass: D1 reached only through the scoped repository; cross-workspace reads, updates and deletes return nothing on local D1. 06 pass: `uow.emit()` puts the outbox row in the state change's batch. 07 n/a. 08 pass (new package API only).
- CL-DATA: 01 pass (new migration only; guard in `pnpm verify`). 02 pass (columns checked in `repository.test.ts`; leading `workspace_id` index checked per table on local D1). 03 pass: `uses the workspace index for scoped list reads` runs EXPLAIN QUERY PLAN; the outbox sweeper and dead-letter alert have partial indexes on unsent and unreplayed rows. 04 pass: `outbox_events.id` is the `evt_` event id; other tables use natural keys (CR-014). 05 pass: no content columns; payloads hold ids.
- CL-TEST: 01 pass (AC-F004-1..4 each have tests named with their ids). 02 pass: a fixed clock and stub D1 in unit tests, local D1 in workerd, no providers. 03 n/a. 04 pass (94% lines, threshold 80% in `vitest.config.ts`). 05 pass.
- CL-SEC: 01 n/a (no routes). 02 pass: no secrets; vault columns hold only ciphertext and last 4. 03 n/a. 04 pass: values are bound parameters, never interpolated. 05 n/a. 06 pass (no outside calls).

### T-007 Event catalog and envelope

**Status:** done

Kind: backend. Size: S. Features: F-005. Depends on: T-005.

The event envelope, defineEvent with versions and zod schemas, and the catalog registry.

Steps:

1. Envelope type and schema.
2. defineEvent(type, version, schema) and lookup.
3. Register the platform events listed in F-005, F-006, F-010, F-012.

Creates: `packages/core/src/events/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `packages/core` 61 unit tests (21 new in `src/events/`; 99.7% lines, threshold 90%), `packages/db` 11 Workers tests on local D1 (3 new), `apps/api` 18 Workers tests; budget 208 KB gzip of 3072 KB.
- Step 1: `packages/core/src/events/envelope.ts`: `eventEnvelopeSchema` with the ten fields of docs/ARCHITECTURE.md (`id` an `evt_` id, `type` matching `EVENT_TYPE_PATTERN`, positive integer `version`, `occurredAt` in ms (an ISO time is read as ms, as `@ce/db`'s outbox schema does), `workspaceId` a `ws_` id or null, `subject`/`actor`/`causationId` normalised to null, `correlationId`, `payload` an object); types `EventInput` and `EventEnvelope<Type, Payload>`; `EVENT_TOPICS` (the seven F-005 queues).
- Step 2: `define.ts`: `defineEvent(type, version, schema, { topic })` registers each (type, version) once and refuses (`event.invalid_definition`) a name not in `noun.past_tense_verb` snake_case form, a version that is not a positive integer or skips the previous version, a schema that is not a zod object, a payload field named like content (`CONTENT_FIELD_NAMES`: body, html, text, snippet, ...), or an unknown topic. Lookups: `findEvent(type, version?)` (newest when omitted), `getEvent` (throws `event.unregistered_type`), `latestEventVersion`, `listEvents`, `isRegistered`. `validate.ts`: `parseEvent(input, { error })` parses envelope then payload with the catalog schema (`event.invalid_envelope`, `event.unregistered_type`, `event.invalid_payload`, all permanent; error details name paths and issue codes, never values); a consumer passes `CORE_ERRORS.malformedMessage` so all three become poison. `validateEvent` is the `createDatabase(env.DB, { validateEvent })` hook. `createEvent(definition, input, { newId, now })` builds a valid event with a fresh `evt_` id and refuses a definition that is not the registered one; `causedBy(event)` gives a follow-up its workspace, correlation id and causation id. Error codes in `errors.ts`.
- Step 3: `catalog.ts` `EVENT_CATALOG` registers the seven platform events at version 1, topic `system`, with strict payloads of ids and small facts: `dead_letter.created`, `dead_letter.replayed` (F-005), `alert.raised` (F-006), `setting.changed` (F-010), `workspace.provisioned`, `workspace.archived`, `member.role_changed` (F-012).
- Tests: `AC-F005-5 accepts a registered type with a valid payload`, `AC-F005-5 throws for an unregistered event type or version`, `AC-F005-5 throws for a payload that fails its schema, naming paths but not values`, `AC-F005-5 throws for an envelope that is not valid`, `AC-F005-5 creates a valid event with a new evt_ id and the time now`, `AC-F005-5 refuses a bad payload and a definition that is not in the catalog` (`src/events/validate.test.ts`); `define.test.ts` (8) and `catalog.test.ts` (4) for the registry rules and the platform events. Integration: `packages/db/test/workers/event-catalog.test.ts` wires `validateEvent` into the unit of work on local D1: `AC-F005-5 commits a registered event with a valid payload and its state change`, `AC-F005-5 throws on emit for an unregistered type, before anything is committed`, `AC-F005-5 throws on emit for a payload that fails its schema, before anything is committed`. That file is outside T-007's Creates list: CR-016 (non-blocking). F-005 stays incomplete (AC-F005-1..4 are T-009's).
- Judgment calls: `defineEvent` takes an optional fourth argument `{ topic }` (default `system`) so the dispatcher (T-009) can route by type; the registry line in docs/ARCHITECTURE.md shows three arguments, which still works. `workspace.provisioned` and `workspace.archived` carry only our `ws_` id; T-015 adds a version if it needs the BuildBase id. `src/index.ts` (T-005's file) does not re-export events; use the `@ce/core/events` subpath.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass (no policy numbers; `version < 1` and `version - 1` are version arithmetic). 04 pass: every event is parsed with zod at emit and on read. 05 pass: every throw is an AppError with a registered `event.*` code. 06 pass (no logging). 07 pass (largest source file 116 lines, kebab-case). 08 pass. 09 pass (`zod` only, D-018).
- CL-ARCH: 01 pass (core imports nothing internal; lint). 02 pass: new code in `packages/core/src/events/`; one test file outside Creates under CR-016. 03 pass: the catalog is the registry at `packages/core/src/events/catalog.ts` named in docs/ARCHITECTURE.md. 04 n/a. 05 n/a (the D1 test uses the scoped repository). 06 pass: `uow.emit()` validates against the catalog before the outbox row joins the batch. 07 n/a. 08 pass (new subpath exports only).
- CL-EVENT: 01 pass (`CL-EVENT-01 registers every platform event at version 1 with a zod schema`). 02 pass: names checked by pattern (review: every verb is past tense), payloads strict and checked against content field names (`CL-EVENT-02 ...`, 2 tests, and `defineEvent` refuses content fields). 03 n/a: no handlers in this task (T-009). 04 pass: `causedBy` passes correlation and causation ids (`CL-EVENT-04 a follow-up event keeps the correlation id and names its cause`); passing them through queues is T-009's. 05 pass: a new version needs the previous one registered and old versions stay readable (`CL-EVENT-05 ...`, 2 tests).
- CL-TEST: 01 pass (AC-F005-5 tested by unit and local D1 tests named with its id). 02 pass: fixed clock and id factory; local D1, no providers. 03 n/a. 04 pass (99.7% lines in core). 05 pass (nothing skipped or weakened).
- CL-SEC: 01 n/a (no routes). 02 pass (no secrets). 03 n/a. 04 pass: payload errors name paths and issue codes, never values (tested with an address in a body field). 05 pass: payloads cannot carry content fields. 06 pass (no outside calls).

### T-008 API Worker skeleton

**Status:** done

Kind: backend. Size: M. Features: F-007, F-006. Depends on: T-004, T-006, T-007, T-076.

Hono app with route registry requiring permissions, error and correlation middleware, CORS, health, config.json and OpenAPI generation.

Steps:

1. Route registry that refuses routes without a permission or `public`.
2. Error middleware mapping AppError to JSON.
3. Correlation id middleware.
4. GET /health, /config.json, /openapi.json; generated openapi.json committed.
5. wrangler.jsonc bindings for D1, R2, KV, Queues, Analytics Engine with dev and prod environments; the deployed environment uses the staging resources listed in docs/infrastructure.md (T-076).

Creates: `apps/api/src/http/**`, `apps/api/src/config/**`

May edit: `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/spike/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 61 Workers tests in workerd (43 new in `src/http/**` and `src/config/**`); `packages/core` 61, `packages/db` 29 + 11, `@ce/testing` 26, `@ce/config` 218 unit tests; budget 160 KB gzip of 3072 KB (the spike is no longer bundled). `wrangler dev --env dev` smoke run: `GET /health` 200, `GET /config.json` 503 naming the two BuildBase ids it lacks, with `X-Correlation-Id`.
- Step 1: `src/http/registry.ts`: `defineRoute({ route, permission, handler })` (a `@hono/zod-openapi` route plus `public` or a permission key, dotted snake_case) and `register(api, prefix, routes)`, which throws `http.route_without_permission` for a missing or malformed permission and `http.duplicate_route` for a method and path registered twice, so the Worker fails at start-up. Each route carries `x-permission` into the OpenAPI document. Non-public routes run the permission guard first; until T-014 installs the BuildBase guard (`setPermissionGuard`, or by editing `registry.ts`, which T-014 may), the guard refuses everyone with `auth.signed_out`. The feature registry is `src/http/routes/index.ts` (`registerRoutes`). Tests: `AC-F007-1 refuses to register a route that declares no permission`, `AC-F007-1 refuses a permission that is neither public nor a permission key`, `AC-F007-1 the whole app fails to build when a feature adds a route without a permission`, `AC-F007-1 every route the Worker serves declares its permission in the OpenAPI document`, `CL-SEC-01 a protected route is refused until a permission guard lets the caller in`, plus duplicate-route and public-route tests (`src/http/registry.test.ts`).
- Step 2: `src/http/middleware/error-handler.ts`: any throw becomes `{ error: { code, kind, message, details, correlationId } }` with the code's status; non-AppErrors become `internal.unexpected` (500) with no cause or text; Hono's 4xx exceptions (malformed JSON) and zod failures (`defaultHook`) become `validation.invalid_input` naming paths and issue codes, never values; unknown paths answer 404 `resource.not_found`; 5xx are logged through the core logger. Tests in `src/http/middleware/middleware.test.ts` (`CL-CODE-05 ...` x2, `CL-CODE-04 ...`) and `registry.test.ts` (`CL-CODE-04 a body that fails its schema answers 400 naming paths, not values`).
- Step 3: `src/http/middleware/correlation.ts`: the HTTP entry point keeps a valid incoming `X-Correlation-Id` `cor_` id (the app's client sends one, AC-F016-3) and otherwise makes a new one; it is echoed on every response, exposed to CORS, put on the request logger and on error bodies. Tests: `AC-F006-1 a request without a correlation id gets a new cor_ id, echoed on the response`, `AC-F006-1 a valid incoming correlation id is kept, not replaced`, `AC-F006-1 an incoming value that is not a cor_ id is replaced with a new one`, `AC-F006-1 log lines and error answers carry the request's correlation id`. Queues, Workflows and outgoing calls are T-009 onward, so F-006 stays incomplete.
- Step 4: `GET /health` (`{ status: "ok" }`), `GET /config.json` and `GET /openapi.json`, all `public`, in `src/http/routes/platform/`. `/config.json` answers a strict schema of `apiBaseUrl` and `buildbase.{orgId, clientId}` read per request from a pluggable `RuntimeConfigSource` (`src/config/runtime-config.ts`), or 503 `config.not_configured` naming the missing or invalid variables. `src/http/openapi/document.ts` generates the OpenAPI 3.1 document from the routes' zod schemas; `apps/api/openapi.json` is committed and regenerated with `node apps/api/src/http/openapi/write-openapi.js` (Node 22 type stripping, Prettier-formatted). Tests: `AC-F007-3 GET /config.json returns the API base URL and BuildBase public ids`, `AC-F007-3 GET /config.json never returns a secret, whatever the Worker holds`, `AC-F007-3 GET /config.json reads its values from the configured source, not the build`, `AC-F007-3 GET /config.json answers 503 naming the missing or invalid variables, never values` (`platform.test.ts`); `AC-F007-2 the committed openapi.json is current (...)`, which fails `pnpm verify` when the file is stale (checked by adding `operationId`s before regenerating: it failed), `AC-F007-2 is generated from the routes' zod schemas`, `AC-F007-2 GET /openapi.json serves the same document` (`openapi.test.ts`).
- CORS (AC-F007-4): `src/http/middleware/cors.ts` allows exactly the configured app origins, with credentials, and gives any other origin no CORS headers (a preflight from it gets 204 with nothing allowed). `readRuntimeConfig` refuses app origins that are not plain https origins (plain http only between local hosts) or not on the API's registrable domain (`src/config/registrable-domain.ts`, knowing `workers.dev` and common country second levels are public suffixes); then no origin is allowed. Tests: six `AC-F007-4 ...` in `src/http/middleware/cors.test.ts` (including the workers.dev staging pair and another account's subdomain) and four in `src/config/config.test.ts`.
- Step 5: `apps/api/wrangler.jsonc`: the top level is the deployed Worker `coldmailer-api` on workers.dev, bound to the T-076 staging resources under the proposed names (`DB` with `migrations_dir` at `packages/db/migrations`, `BLOBS`, `CACHE`, seven topic queue producers `QUEUE_*`) plus Analytics Engine `METRICS` (dataset `coldmailer_staging_metrics`, created on first write), `observability` on and `keep_vars` so dashboard variables survive deploys; `env.dev` is local-only (`coldmailer-api-dev`, local resource ids, localhost `API_BASE_URL` and `APP_ORIGINS`). `wrangler deploy --dry-run` lists every binding for both. `src/config/env.ts` types them; `src/config/bindings.test.ts` (6 tests) uses D1, R2, KV, all seven producers and the dataset in workerd. The dead-letter queue and consumers are T-009's. No Cloudflare resource was created or changed, so `CLF_ADMIN_TOKEN` was not used.
- Spike: `src/index.ts` no longer mounts the T-004 spike (its routes declare no permission); the spike stays in `src/spike/` as the reference for T-014 and T-063, and its tests drive `spikeApp()` directly (`the T-004 spike routes are no longer served by the Worker`).
- Judgment calls: (1) `/config.json` reads Worker variables until the settings registry exists; T-012/T-013 swap `runtimeConfigSource` in `src/http/routes/index.ts` (CR-017). (2) The top level of `wrangler.jsonc` is the deployed environment so that `pnpm run deploy` keeps working unchanged; Wrangler warns that no `--env` was named, which T-072 can silence (CR-018). (3) The registrable-domain check uses a short list of multi-label public suffixes rather than the full Public Suffix List; the CORS allowlist itself is exact.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass (no policy numbers; HTTP status codes only). 04 pass: request params, query and bodies are parsed by the routes' zod schemas (`defaultHook`), variables by `readRuntimeConfig`, the served config by its strict schema. 05 pass: every throw is an AppError with a registered code (`http.*`, `config.not_configured`); nothing swallowed. 06 pass: request logs through `@ce/core/logger` with the correlation id; error logs carry code, kind and status only. 07 pass (largest new source file 116 lines, largest test 174; kebab-case). 08 pass. 09 pass (`hono`, `@hono/zod-openapi`, `zod` only; `prettier` is dev tooling in the generator script).
- CL-ARCH: 01 pass (lint boundaries; no BuildBase import outside `src/spike/`). 02 pass: new code in `src/http/**` and `src/config/**`; edits only to `src/index.ts`, `wrangler.jsonc`, `src/spike/**` and the always-editable `apps/api/openapi.json`, TASKS.md and CHANGE-REQUESTS.md. 03 pass: routes plug in through `src/http/routes/index.ts`, the registry docs/ARCHITECTURE.md names. 04 pass (no outside calls). 05 pass (no D1 queries outside the bindings probe in a test). 06 n/a (no state changes). 07 n/a. 08 pass: the API only adds endpoints; the OpenAPI file is new.
- CL-TEST: 01 pass (AC-F007-1..4 and the HTTP part of AC-F006-1 have tests named with their ids). 02 pass: fake variables and secrets only (`src/http/fixtures/http.ts`), local bindings, no provider calls. 03 n/a. 04 n/a for `packages/core` (unchanged, 99.7%); the Workers pool does not measure coverage, and review finds every new module and branch exercised. 05 pass (nothing skipped or weakened; the spike tests changed only their entry point).
- CL-SEC: 01 pass: the registry refuses a route without a permission and guards every non-public one, closed by default. 02 pass: no secrets anywhere; `/config.json` has a strict public schema and a test with fake secrets in the env. 03 n/a (no webhooks). 04 n/a. 05 n/a. 06 pass (no outside calls; CORS limited to configured same-site origins).

### T-009 Event bus runtime

**Status:** done

Kind: backend. Size: L. Features: F-005. Depends on: T-008. Completes: F-005.

Outbox dispatcher, topic queues, consumer router, handler registry with idempotency, retries by kind, dead letters and the sweeper.

Steps:

1. Dispatcher after commit; sweeper cron every OUTBOX_SWEEP_SECONDS.
2. Queue consumer that routes by event type to registered handlers.
3. processed_events guard; retry policy from RETRY_DELAYS_SECONDS; DLQ consumer writing dead_letters.
4. Integration tests injecting each failure kind.

Creates: `apps/api/src/events/**`, `apps/api/src/cron/**`

May edit: `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 97 Workers tests in workerd on local D1 (36 new in `src/events/**` and `src/cron/**`), `packages/db` 30 unit (1 new) + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 206 KB gzip of 3072 KB.
- Step 1: `src/events/publish.ts` `commitAndDispatch(runtime, uow, events)` emits into the unit of work, commits, then `src/events/dispatcher.ts` sends each event to its topic queue (`src/events/queues.ts`: topic to producer binding, `sendBatch` in chunks of the Queues platform limit) and marks the rows sent through each row's own workspace scope; a failed send is logged and left unsent. `src/cron/outbox-sweep.ts` sends rows unsent after OUTBOX_SWEEP_SECONDS from every workspace and the instance, page by page, through the new read-only `createOutboxReader(env.DB)` in `@ce/db` (CR-019). `src/cron/index.ts` maps schedules to jobs (`cronEvery(OUTBOX_SWEEP_SECONDS)` = `* * * * *`), and `wrangler.jsonc` `triggers.crons` runs it in both environments. Tests: `AC-F005-1 sends a committed event to its topic queue and marks its outbox row sent`, `AC-F005-1 keeps the committed row unsent when the queue refuses, for the sweeper` (`dispatch.test.ts`); `AC-F005-1 delivers an event committed by a Worker that stopped before dispatching it`, `AC-F005-1 sweeps every workspace and the instance, page by page`, `AC-F005-1 leaves rows unsent when the queue refuses, and the cron run fails` (`src/cron/outbox-sweep.test.ts`); `AC-F005-1 reads unsent rows of every workspace, oldest first, up to a limit` (`packages/db/test/outbox-reader.test.ts`); `AC-F005-1 runs the outbox sweep every OUTBOX_SWEEP_SECONDS, ...` (`wrangler.test.ts`).
- Step 2: `src/events/consumer.ts` is the Worker's `queue()` (`src/index.ts`): it parses each message with `parseEvent` (an unreadable one is poison), routes by type to the handlers of `src/events/handlers/index.ts` (`createHandlerRegistry().on(type, handler)`, refusing types not in the catalog, malformed names and duplicates; empty for now), and acks or retries the message. Topic queues and the dead-letter queue are told apart by name. Tests: `registry.test.ts` (4), `the Worker exports queue(), ...`, `acknowledges an event no handler is registered for`.
- Step 3: `src/events/run-handler.ts` skips a handler with a `processed_events` row (or an unreplayed dead letter), and commits the handler's changes, its follow-up events and the `(event_id, handler)` mark in one batch. Failures by kind: retryable retries with `RETRY_DELAYS_SECONDS[attempts - 1]` and is dead-lettered after the last; permanent is acked with the handler's declared follow-up events, or dead-lettered when it declares none; poison is dead-lettered at once (CR-020). `src/events/dead-letters.ts` stores handler, error code and masked message, attempts, first and last failure times and the parsed event, and emits `dead_letter.created` in the same batch; `replayDeadLetter` marks it replayed, emits `dead_letter.replayed` and sends the original event with its original id (the API for it is T-010's). The dead-letter queue consumer records every handler that had not finished as `event.retries_exhausted`. `wrangler.jsonc` adds a consumer per topic queue (`max_retries` = RETRY_DELAYS_SECONDS length, `dead_letter_queue` the T-076 dead-letter queue) and one for the dead-letter queue, in both environments. Tests: `AC-F005-2 runs each handler once and does nothing on redelivery`, `AC-F005-2 commits the handler's changes and follow-ups with its processed mark`; `AC-F005-4 stores handler, error, attempts and times, and emits dead_letter.created`, `AC-F005-4 replays with the original event id; only the failed handler runs again`, `AC-F005-4 a replayed event that fails again refreshes its dead letter`, `AC-F005-4 the dead-letter queue consumer records every handler that had not finished`, `AC-F005-4 consumes the dead-letter queue, ...` (`wrangler.test.ts`), plus refused replays.
- Step 4 (injected failures, `consumer.test.ts`): `AC-F005-3 retries a retryable failure on the RETRY_DELAYS_SECONDS schedule`, `AC-F005-3 dead-letters a retryable failure once the schedule runs out`, `AC-F005-3 treats an unknown thrown value as retryable`, `AC-F005-3 acknowledges a permanent failure and emits the handler's follow-up event`, `AC-F005-3 dead-letters a permanent failure from a handler that declares no follow-up`, `AC-F005-3 sends poison straight to dead letters, on the first attempt`, `AC-F005-3 dead-letters an unreadable message as poison, keeping only ids`, `retries the whole message when the runtime itself fails, keeping the correlation id`, and `AC-F005-3 consumes every topic queue, ...` (`wrangler.test.ts`). AC-F005-5 on the API side: `AC-F005-5 an unregistered type or a payload that fails its schema throws before commit` (`dispatch.test.ts`), besides T-007's tests. F-005 is complete: AC-F005-1..5 all have tests.
- Judgment calls (CR-019, CR-020): the cross-workspace outbox read lives in `@ce/db` as a new read-only export; handlers declare their own permanent-failure follow-ups; poison is stored without the message. Workers tests apply the committed migrations to local D1 from `src/events/fixtures/database.ts` (Vite raw import), since `vitest.workers.config.ts` is not in this task's files. No Cloudflare resource was created or changed, so `CLF_ADMIN_TOKEN` was not used; the consumers and cron reach staging with the next deploy (T-072).
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: delays from RETRY_DELAYS_SECONDS, sweep age from OUTBOX_SWEEP_SECONDS; the only other number is Cloudflare's `sendBatch` message limit, named as a platform limit; `max_retries` and the cron in `wrangler.jsonc` are checked against the constants by `wrangler.test.ts`. 04 pass: queue messages parsed by `parseEvent` (zod), replayed messages too. 05 pass: every throw is an AppError with a registered code (`event.invalid_handler`, `event.retries_exhausted`, `dead_letter.not_replayable`); failures after commit are logged, not swallowed. 06 pass: logs through `@ce/core/logger` with the event's correlation id; error lines carry code and kind only (a test checks a thrown message never reaches the log). 07 pass (largest source file 162 lines, largest test 256; kebab-case). 08 pass. 09 pass (no new dependency).
- CL-ARCH: 01 pass (lint boundaries: `apps/api` uses `@ce/core` and `@ce/db` only). 02 pass with CR-019: new code in `src/events/**` and `src/cron/**`; edits to `src/index.ts` and `wrangler.jsonc`; outside the lists only the additive `@ce/db` outbox reader. 03 pass: handlers plug in through `src/events/handlers/index.ts`, topics through `src/events/queues.ts`, schedules through `CRON_JOBS`. 04 pass (no outside calls). 05 pass: every query goes through the scoped repository except the read-only outbox reader in `@ce/db` (CR-019). 06 pass: dead letters and follow-ups are written with their events in one batch; handlers get no way to call each other. 07 n/a. 08 pass: nothing removed; no endpoint added.
- CL-TEST: 01 pass (AC-F005-1..5 each have tests named with their id). 02 pass: local D1, recording queue producers and a fake clock from `@ce/testing`; no real provider. 03 n/a. 04: `packages/db` unit coverage 94.4% lines; the Workers pool does not measure coverage for `apps/api`, and review finds every new module and branch exercised. 05 pass (nothing skipped or weakened).
- CL-SEC: 01 n/a (no routes). 02 pass (no secrets; dead letters keep the masked AppError message, never a cause). 03 n/a. 04 pass: an unreadable message is never stored, so content that failed a strict schema is not kept. 05 n/a. 06 pass (Cloudflare Queues only).
- CL-EVENT: 01 pass: no new event types; the bus emits the catalog's `dead_letter.created` and `dead_letter.replayed`, and the registry refuses unregistered types. 02 pass: payloads carry ids. 03 pass: `processed_events` guard tested with redelivery; handlers declare failure kinds through AppError codes and `onPermanentFailure`. 04 pass: follow-ups, dead-letter and replay events keep the correlation id and name their cause (`AC-F005-2 commits the handler's changes and follow-ups ...`, `AC-F005-4 stores ...`, `CL-EVENT-04 sends the envelope with its correlation and causation ids, ids only`). 05 pass: a handler is registered per type and runs for every version.

### T-010 Observability and event explorer

**Status:** done

Kind: backend. Size: M. Features: F-006. Depends on: T-009. Completes: F-006.

Metrics, the events and dead-letter APIs with replay, and alert checks.

Steps:

1. Handler runner writes Analytics Engine points.
2. GET /v1/events, /v1/events/{id}, /v1/dead-letters, POST replay.
3. Alert cron for DLQ age and queue lag emitting alert.raised.

Creates: `apps/api/src/observability/**`, `apps/api/src/http/routes/events/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/cron/index.ts`, `apps/api/wrangler.jsonc`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 118 Workers tests in workerd on local D1 (21 new in `src/observability/**` and `src/http/routes/events/**`), `packages/db` 33 unit (3 new) + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 211 KB gzip of 3072 KB.
- Step 1: `src/observability/metrics.ts` writes one Analytics Engine point per handler run to the `METRICS` binding (index: type; blobs: type, handler, outcome, workspace or `instance`, error code; doubles: duration ms, lag ms since the event occurred, attempt, version); a dataset that throws is logged, never fails the run. `src/events/run-handler.ts` times every run and records its outcome (`processed`, `skipped`, `followed_up`, `dead_lettered`, `retry`, or `failed` when the runtime itself threw); `EventRuntime` gains `metrics` and `health` (CR-021). Tests (`metrics.test.ts`): `AC-F006-3 writes one point per handler run with type, handler, outcome and duration`, `AC-F006-3 records a permanent failure with a follow-up as followed_up`, `AC-F006-3 records a run the runtime itself failed as failed, with its error code`, `AC-F006-3 lays the point out for Analytics Engine: type index, blobs and doubles`, `AC-F006-3 writes to the METRICS dataset, and a dataset that throws never fails the run`.
- Step 2: `src/http/routes/events/` registers `GET /v1/events` (filters `correlationId`, `subject`, `type`, `since`, `until`; newest first; opaque keyset cursor; at most the new constant EVENTS_PAGE_SIZE), `GET /v1/events/{id}` (the event, what each handler did with it from `processed_events` and `dead_letters`, and the events it caused), `GET /v1/dead-letters` (`status` unresolved by default, replayed or all) and `POST /v1/dead-letters/{id}/replay` (id `<event id>:<handler>`; T-009's `replayDeadLetter` with the request's correlation id and the caller as actor; 409 `dead_letter.already_replayed`). Permissions `events.read` and `dead_letters.replay`; every read and replay goes through `db.forWorkspace(caller.workspaceId)`, the caller coming from `setCallerResolver`, which refuses everyone until T-014 (CR-022). `openapi.json` regenerated. Tests (`events.test.ts`, `dead-letters.test.ts`): `AC-F006-2 filters by correlation id, scoped to the caller's workspace`, `AC-F006-2 filters by subject id, type and time`, `AC-F006-2 pages newest first with an opaque cursor, at most EVENTS_PAGE_SIZE a page`, `AC-F006-2 one inbound event reads as a linked timeline: handlers and follow-ups` (the feature's integration test), `AC-F006-2 answers 404 for another workspace's event and 400 for a non-event id`, `AC-F006-2 lists the workspace's unresolved dead letters, and replays one`, `AC-F006-2 refuses to replay another workspace's dead letter, or a malformed id`, `AC-F006-2 pages dead letters with a cursor`, `AC-F006-2 every explorer route needs a caller; none is open by default`.
- Step 3: `src/observability/alerts.ts` `checkAlerts`, an `alert_check` job on the every-minute schedule of `src/cron/index.ts` (jobs sharing a schedule now run together). It reads instance-wide aggregates through the new read-only `createHealthReader(env.DB)` in `@ce/db` (CR-021) and commits an instance-wide `alert.raised` per alert, which T-038 turns into notifications (F-031): `dead_letters_unresolved` when unreplayed dead letters pass DLQ_ALERT_MINUTES (once per check in which another one crossed the age), `queue_lag` per topic when events committed to the outbox wait QUEUE_LAG_ALERT_MINUTES for their queue (once per backlog). Tests (`alerts.test.ts`, `packages/db/test/health-reader.test.ts`): `AC-F006-4 raises alert.raised once a dead letter stays unresolved past DLQ_ALERT_MINUTES`, `AC-F006-4 does not alert for a dead letter replayed before DLQ_ALERT_MINUTES`, `AC-F006-4 raises queue_lag per topic once events wait QUEUE_LAG_ALERT_MINUTES for their queue`, `AC-F006-4 runs every minute from cron, next to the outbox sweep`, and three `AC-F006-4` reader tests.
- AC-F006-1: requests by T-008's middleware tests; `correlation.test.ts` adds `AC-F006-1 a queue message keeps its event's correlation id in logs and follow-ups`, `AC-F006-1 a cron run is an entry point: it starts a new correlation id, events keep theirs`, `AC-F006-1 an outgoing call carries the correlation id, unless the caller set one` (`correlatedFetch` in `src/observability/outgoing.ts`, for adapters). No Workflow exists yet; the Workflow tasks carry the id in their params (CR-022). F-006 is complete: AC-F006-1..4 all have tests.
- Judgment calls (CR-021, CR-022): queue lag is measured on the producer side (outbox rows not yet delivered), since a Worker cannot read Cloudflare's queue backlog without an API token; delivery lag per handler run is in the metrics. Two existing tests list exact paths and cron jobs and now include the new ones (`openapi.test.ts`, `outbox-sweep.test.ts`); no test was weakened. No Cloudflare resource was created or changed (the Analytics Engine dataset is created on first write), so `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: ages from DLQ_ALERT_MINUTES and QUEUE_LAG_ALERT_MINUTES, page size from the new EVENTS_PAGE_SIZE (CONSTANTS.md and `@ce/core/constants` together); the only other numbers are unit conversions and Cron's one-minute granularity. 04 pass: query, path params and cursors are parsed with zod (invalid input is 400 `validation.invalid_input`). 05 pass: AppErrors with registered codes (`dead_letter.already_replayed` new); a failed metric write is logged, not swallowed. 06 pass: core logger only, with the correlation id; alert lines carry counts only. 07 pass (largest source file 199 lines, largest test 186; kebab-case). 08 pass. 09 pass (no new dependency).
- CL-ARCH: 01 pass (lint boundaries; `apps/api` reaches Drizzle only through `@ce/db`). 02 pass with CR-021: new code in `src/observability/**` and `src/http/routes/events/**`; edits to `src/http/routes/index.ts`, `src/cron/index.ts`, `wrangler.jsonc` (comment); outside the lists only the files CR-021 names. 03 pass: routes through the route registry, the alert job through `CRON_JOBS`, metrics through the event runtime. 04 pass (no outside calls). 05 pass: every explorer query goes through `db.forWorkspace`; the alert check's instance-wide reads are the read-only aggregates of `createHealthReader` (CR-021), and the alert is committed through the instance scope. 06 pass: alerts are events committed through the outbox; no handler calls another. 07 n/a. 08 pass: four endpoints and one error code added; nothing removed or renamed (`openapi.json` only grows).
- CL-TEST: 01 pass (AC-F006-1..4 each have tests named with their id). 02 pass: local D1, recording queues and metrics, a fake clock from `@ce/testing`, fake values only; no real provider. 03 n/a. 04: `packages/db` unit coverage 94.6% lines (`health-reader.ts` 100%); the Workers pool does not measure coverage for `apps/api`, and review finds every new module and branch exercised. 05 pass (nothing skipped or weakened).
- CL-SEC: 01 pass: every new route declares `events.read` or `dead_letters.replay` (`x-permission` in `openapi.json`) and is refused before sign-in (401); replay is not a sensitive action in REFERENCE.md, so no recent sign-in check. 02 pass (no secrets; dead letters show only the masked error message). 03 n/a (no webhooks). 04 pass: payloads are ids and small facts by the catalog's rules; nothing is executed or rendered. 05 pass: results are limited to the caller's workspace (tests read another workspace's chain and get nothing or 404). 06 pass (Cloudflare D1, Queues and Analytics Engine only).

### T-011 Vault

**Status:** done

Kind: backend. Size: M. Features: F-008. Depends on: T-008. Completes: F-008.

Envelope encryption with MASTER_KEY, masked reads, audited replacement.

Steps:

1. Data key per account, wrapped by MASTER_KEY.
2. put/get/replace/delete with audit and last_used_at.
3. Health check for a wrong key.

Creates: `apps/api/src/platform/vault/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 137 Workers tests in workerd on local D1 (19 new in `src/platform/vault/**`), `packages/db` 33 unit + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 211 KB gzip of 3072 KB.
- Step 1: `src/platform/vault/master-key.ts` imports MASTER_KEY (base64 of 32 random bytes, `openssl rand -base64 32`) as a non-extractable AES-256-GCM key; `data-keys.ts` gives each account (a workspace, or the instance) a random 32-byte data key, created on its first secret and stored in `data_keys` only wrapped by MASTER_KEY (AES-256-GCM, fresh 96-bit nonce, bound to `account:version` as additional data; a concurrent first write reuses the winner's key). `crypto.ts` holds the Web Crypto helpers; every entry is bound to `account:name:version`, so a row copied elsewhere does not decrypt. Tests (`crypto.test.ts`, `vault.test.ts`): `AC-F008-1 seals and opens a value with AES-256-GCM, a fresh nonce each time`, `AC-F008-1 refuses to open with another key, another context or altered bytes`, `AC-F008-1 round-trips base64 and rejects text that is not base64`, `AC-F008-1 imports MASTER_KEY as a non-extractable AES-256 key`, `AC-F008-1 stores ciphertext under a data key wrapped by MASTER_KEY, never the value` (opens the envelope by hand), `AC-F008-1 gives each workspace and the instance its own data key`, `AC-F008-1 two first secrets stored at once share one data key`, `AC-F008-1 a ciphertext copied to another workspace does not decrypt there`.
- Step 2: `vault.ts` `createVault({ db, env, now }).forWorkspace(id) | .forInstance()` with `put` (409 on a taken name), `get` (runtime use: a `SecretValue` whose JSON and string forms are masked; only `reveal()` gives the value; updates only `last_used_at`), `replace`, `delete` (404 when missing), `describe` and `list` (metadata with `masked`/`last4` and times, strict `secretMetadataSchema`, never value or ciphertext). The masked form shows the last 4 characters, and none for a secret shorter than 12. Storing, replacing and deleting write `secret.stored`/`secret.replaced`/`secret.deleted` to `audit_log` (actor, time, correlation id, before/after as name, masked form and key version) in the same batch as the change. Tests (`vault.test.ts`): `AC-F008-2 reads return masked metadata with the last 4 characters, never the value`, `AC-F008-2 a short secret shows no characters at all`, `AC-F008-2 lists only the account's own secrets, by name`, `AC-F008-3 storing, replacing and deleting each write an audit entry with who and when`, `AC-F008-3 runtime use only updates last_used_at`, `AC-F008-3 refuses a taken name, a missing secret or bad input without an audit entry`.
- Step 3: `health.ts` `checkVaultHealth({ db, env, workspaceId? })` answers `ok` (data keys `verified` or `none` yet) or `error` with `vault.master_key_missing`, `vault.master_key_invalid` or `vault.master_key_wrong` and a message saying how to fix it; `assertVaultReady` throws the same 503 AppError for features to call before they start. With a wrong key `get`, `put` and `replace` refuse with 503; `describe`, `list` and `delete` still work so an admin can see and remove entries. Tests (`health.test.ts`, `crypto.test.ts`): `AC-F008-4 reports ok with the right MASTER_KEY, before and after the first secret`, `AC-F008-4 reports a clear error for a missing or malformed MASTER_KEY`, `AC-F008-4 with a wrong MASTER_KEY, health reports it and secret features refuse to start`, `AC-F008-4 checks a named workspace's data key too`, `AC-F008-4 refuses a missing or malformed MASTER_KEY with a clear error`. F-008 is complete: AC-F008-1..4 all have tests.
- Judgment calls (CR-023): `/health` does not show the vault yet, because `src/http/routes/platform/health.ts` is outside T-011's lists; the MASTER_KEY format needs to reach docs/staging.md; runtime use also moves `updated_at`, which the scoped repository sets on every update (the audit log and `updatedBy` say who changed a secret and when); no route exposes the vault yet (T-013 and later call it). No Cloudflare resource was created or changed and no secret value was set; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: no policy numbers; 32-byte keys and 12-byte nonces are AES-256-GCM parameters, and the 4-character tail is the criterion's own format. 04 pass: secret names, values and the change context are parsed with zod (`parseWith`); MASTER_KEY is validated before use. 05 pass: every throw is an AppError with a registered code (`vault.*` new, else `resource.*`, `validation.invalid_input`); the two `catch` blocks in `crypto.ts` turn a failed tag check or bad UTF-8 into null, which every caller reports as `vault.master_key_wrong` or `vault.secret_unreadable`. 06 pass: the vault logs nothing; error details carry names, accounts and key versions only. 07 pass (largest source file 246 lines, largest test 241; kebab-case). 08 pass. 09 pass (Web Crypto and `zod` only).
- CL-ARCH: 01 pass (lint boundaries; D1 only through `@ce/db`). 02 pass: only new files under `apps/api/src/platform/vault/**`, plus TASKS.md and CHANGE-REQUESTS.md. 03 pass: nothing else edited; features import `createVault`/`checkVaultHealth` from the folder. 04 pass (no outside calls). 05 pass: every query goes through `db.forWorkspace` or `db.forInstance`; integration tests show one workspace cannot read another's secrets. 06 pass: the vault emits no event (F-008 lists none); each change and its audit row commit in one batch. 07 n/a. 08 pass (no endpoint, field or event removed).
- CL-TEST: 01 pass (AC-F008-1..4 each have tests named with their id). 02 pass: local D1, a `FakeClock` from `@ce/testing`, MASTER_KEY values generated at random per run, fake secret strings only. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (missing, malformed and wrong keys, races, copied rows, not-found, conflict, invalid input). 05 pass (nothing skipped or weakened).
- CL-SEC: 01 n/a (no route added). 02 pass: secrets exist only encrypted in `vault_entries`; data keys only wrapped; tests assert no row, metadata, audit entry, error or health report contains a value or key. 03 n/a. 04 n/a. 05 pass: accounts are isolated by the scoped repository and by binding each ciphertext to its account. 06 pass (no outside calls).

### T-012 Settings registry

**Status:** done

Kind: backend. Size: M. Features: F-010. Depends on: T-009, T-011. Completes: F-010.

Versioned settings sections with schemas, scopes, limits, KV cache and setting.changed.

Steps:

1. Section registry and GET/PUT routes.
2. Workspace overrides bounded by instance limits.
3. Cache invalidation on setting.changed.

Creates: `apps/api/src/platform/settings/**`, `apps/api/src/http/routes/settings/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 161 Workers tests in workerd on local D1 and KV (24 new in `src/platform/settings/**` and `src/http/routes/settings/**`), `packages/db` 33 unit + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 215 KB gzip of 3072 KB.
- Step 1: `src/platform/settings/section.ts` `defineSettingsSection({ key, scope, description, schema, defaults, limits?, privateFields? })` checks the key (snake_case), scope (`instance` or `workspace`), description and that the defaults parse, and freezes the parsed defaults; `registry.ts` holds `settingsSections` (the extension point named in docs/ARCHITECTURE.md; a key twice stops the Worker, an unknown key answers 404 `setting.unknown_section`). No product section is registered yet; features add theirs. `settings.ts` `createSettings({ runtime, cache, logger }).forWorkspace(id) | .forInstance()` with `read`, typed `value(section)` and `update(section, { value, version }, { actor, correlationId })`. Routes in `src/http/routes/settings/`, registered at `/v1/settings`: `GET/PUT /v1/settings/{section}` (the caller's workspace; permissions `settings.read`, `settings.update`) and `GET/PUT /v1/settings/{section}/instance` (the instance's value; `instance_settings.read`, `instance_settings.update`); `openapi.json` regenerated. A change names the version it was based on (409 `resource.conflict` when stale), writes the next version (the row is replaced, so of two concurrent changes one fails on the unique index), an audit entry and `setting.changed` (`{ scope, section, version }`, subject `setting:<section>`, the caller as actor, the request's correlation id) in one batch, then dispatches. Saving the same value is a no-op. Tests: `AC-F010-1 each section has a zod schema, a scope and a default`, `AC-F010-1 refuses a section without a valid key, scope, description or default`, `AC-F010-1 finds sections by key, refuses one twice and answers 404 for an unknown key`, `AC-F010-1 every section of the Worker is well formed` (`section.test.ts`); `AC-F010-1 a section nobody changed reads its default at version 0`, `AC-F010-1 refuses a value that does not match the section's schema`, `AC-F010-2 a change bumps the version and emits setting.changed in the same batch`, `AC-F010-2 refuses a change based on an old version, and two changes at once`, `AC-F010-2 saving the same value again changes nothing`, `AC-F010-4 every change is audited with actor, before and after, private fields left out` (`settings.test.ts`); through the API: `AC-F010-1 reads a section's default, scope and version 0, and 404s an unknown one`, `AC-F010-1 refuses a body that does not match, and every route needs a caller`, `AC-F010-2 a change bumps the version, emits setting.changed and is read back at once`, `AC-F010-4 every change through the API is audited with the caller, before and after` (`routes/settings/settings.test.ts`).
- Step 2: a workspace section has two layers: the instance's value (every workspace's default, and its limits) and each workspace's override. A section names numeric fields `atMost`/`atLeast` the instance's value; an override past one answers 422 `setting.over_limit` naming the fields, with nothing written; an override saved before the instance tightened a limit is read back within it; a workspace cannot change an instance section (409 `setting.instance_only`). Reads answer the effective value, its `source` (`default`, `instance`, `workspace`) and the limits. Tests: `AC-F010-3 names the fields an override takes past the instance's value`, `AC-F010-3 brings an override back within limits the instance tightened later` (`section.test.ts`), `AC-F010-3 a workspace override cannot exceed the instance's limit`, `AC-F010-3 the instance sets the limits: raising one allows more, lowering one caps overrides`, `AC-F010-3 a workspace cannot change an instance-wide section` (`settings.test.ts`), `AC-F010-3 refuses a workspace override past the instance limit, until the instance raises it` (API).
- Step 3: `cache.ts` caches each layer in KV (`CACHE`, key `settings:<workspace id or instance>:<section>`) with its own timestamp and `expirationTtl` SETTINGS_CACHE_SECONDS, and treats an older entry as a miss; a change clears its layer in the request, and `handler.ts` (`settings.cache_invalidator`, registered in `src/events/handlers/index.ts` on `setting.changed`) clears it again when the event arrives, covering a failed clear or a read that raced the change. Tests: `AC-F010-2 reads come from KV, and a change replaces the changed layer's entry at once`, `AC-F010-2 a cached layer is trusted for SETTINGS_CACHE_SECONDS at most` (fake clock), `AC-F010-2 clears the cached layer of the changed section, and skips a redelivery`, `AC-F010-2 the Worker's handler clears the instance layer through the CACHE binding` (`handler.test.ts`). F-010 is complete: AC-F010-1..4 all have tests.
- Judgment calls and files outside the lists (CR-024): `src/events/registry.test.ts` and `src/http/openapi/openapi.test.ts` hold exact lists that now include the handler and the settings paths (same strength); the routes reuse the caller resolver of `src/http/routes/events/caller.ts`, which T-014 replaces; the handler reaches KV through `env` from `cloudflare:workers`, imported when it runs, because handlers get no bindings; CR-017 (`/config.json` from settings) is left to T-013, which stores the BuildBase ids; CR-023 names T-013 or T-072, not T-012. No Cloudflare resource was created or changed (`CACHE` exists since T-076); `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: the cache lifetime is SETTINGS_CACHE_SECONDS; the test sections take their defaults from `@ce/core/constants`. 04 pass: path params and bodies by the routes' zod schemas, each value by its section's schema, the change context by `settingChangeSchema`, cache entries and the event payload by zod before use. 05 pass: every throw is an AppError with a registered code (`setting.*` new, else `resource.*`, `validation.invalid_input`, `auth.signed_out`); the one `catch` (a failed in-request cache clear) logs code and kind and leaves the clear to the handler. 06 pass: logs through the request logger with code and kind only. 07 pass (largest source file 210 lines, largest test 298; kebab-case). 08 pass. 09 pass (`zod`, `hono`, `@hono/zod-openapi` only).
- CL-ARCH: 01 pass (lint boundaries; D1 only through `@ce/db`). 02 pass with CR-024: new files under `apps/api/src/platform/settings/**` and `apps/api/src/http/routes/settings/**`; edited `src/http/routes/index.ts` and `src/events/handlers/index.ts` (May edit), `apps/api/openapi.json`, TASKS.md and CHANGE-REQUESTS.md (always editable), and two exact-list tests (CR-024). 03 pass: wired by one `register` line and one `.on` line. 04 pass (no outside calls). 05 pass: every query goes through `db.forWorkspace` or `db.forInstance`; tests show a workspace reads only its own override. 06 pass: `setting.changed` commits in the same batch as the row and audit entry; the handler only clears KV. 07 n/a. 08 pass (only new paths; no endpoint, field or event removed).
- CL-TEST: 01 pass (AC-F010-1..4 each have tests named with their id). 02 pass: local D1 and KV, recording queues and a `FakeClock` from `@ce/testing`, test-only sections. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (defaults, stale versions, races, no-op saves, limits both ways, wrong scope, bad input, cache age, redelivery). 05 pass (nothing skipped or weakened; the two edited tests assert exact lists as before).
- CL-SEC: 01 pass: the four routes declare `settings.read`, `settings.update`, `instance_settings.read`, `instance_settings.update`; every route answers 401 without a caller, and a change without a named user is refused. 02 pass: settings never hold secrets; the audit log redacts a section's private fields and any secret-named field; payloads and logs carry no values (asserted). 03 n/a. 04 n/a. 05 pass: overrides are scoped to the caller's workspace. 06 pass (no outside calls).

### T-013 First-run setup API

**Status:** done

Kind: backend. Size: M. Features: F-009. Depends on: T-012.

Setup gate middleware, setup token check, BuildBase credential test and storage.

Steps:

1. 503 for every route except setup and health before setup.
2. POST /v1/setup/verify and /v1/setup/buildbase.
3. Burn the token after the first admin.

Creates: `apps/api/src/platform/setup/**`, `apps/api/src/http/routes/setup/**`

May edit: `apps/api/src/http/routes/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 186 Workers tests in workerd on local D1 and KV (25 new in `src/platform/setup/setup.test.ts` and `src/http/routes/setup/setup.test.ts`), `packages/db` 33 unit + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 224 KB gzip of 3072 KB.
- Step 1: `src/http/routes/setup/gate.ts` `setupGate(api)`, installed first by `registerRoutes`: until BuildBase details are saved, a request that matches a registered route answers 503 `setup.required` (a message saying to open the setup page), whoever is signed in; `/health`, `/config.json`, `/openapi.json` and `/v1/setup/**` stay open, unknown paths keep their 404. The state comes from `isInstanceSetUp(env)` through the settings KV cache. Tests: `AC-F009-1 before setup, every route except setup and health answers 503 with a setup message`, `AC-F009-1 health, the app's config, the API document and setup stay open; unknown paths 404`, `AC-F009-1 once BuildBase details are saved, the other routes answer as usual`.
- Step 2: `POST /v1/setup/verify` checks SETUP_TOKEN (JSON body; SHA-256 then `timingSafeEqual`) or a signed-in instance admin and answers `{ setup: { status, buildbase, adminClaimed, tokenAccepted, vault }, via }`, the vault part from `checkVaultHealth` so a bad MASTER_KEY shows on the setup page. `POST /v1/setup/buildbase` checks access, then MASTER_KEY (`assertVaultReady`), then tests the details with BuildBase (`src/platform/setup/credentials.ts`: the token must be `<orgId>:<secret>`, a hosted sign-in request for the org and client id, and the org-token exchange `POST /api/v1/auth/service-session`), and only then stores the client secret and org API token in the instance vault (`buildbase.client_secret`, `buildbase.api_token`, put or replace, audited) and the public ids in the setup state, an instance settings section kept in its own registry (`src/platform/setup/state.ts`, versioned, audited, `setting.changed`). Refusals answer 422 `setup.credentials_refused` naming fields, never values; BuildBase unreachable or without the route answers 503 `dependency.unavailable`. `openapi.json` regenerated. `runtimeConfigSource` is now `setupConfigSource` (CR-017): `/config.json` serves the saved BuildBase ids. Tests: `AC-F009-2 accepts details BuildBase accepts, with a token exchange`, `AC-F009-2 names the fields BuildBase refused, never their values`, `AC-F009-2 refuses a token of another organisation without sending it`, `AC-F009-2 answers 503 when BuildBase cannot be reached or does not have the route`, `AC-F009-2 takes only an https BuildBase URL (http only for a local host)`, `AC-F009-2 tests first, then puts the secrets in the vault and the ids in the setup state`, `AC-F009-2 saves nothing when BuildBase refuses the details`, `AC-F009-2 saves nothing when MASTER_KEY cannot open the vault`, `AC-F009-2 /config.json serves the BuildBase ids setup saved, else the variables' ids` (`platform/setup/setup.test.ts`); `AC-F009-3 checks the setup token and answers where setup stands`, `AC-F009-3 answers 503 naming SETUP_TOKEN when the Worker has none`, `AC-F009-2 reports a vault that MASTER_KEY cannot open, so the page can say what to fix`, `AC-F009-2 tests the credentials with a token exchange before saving them to the vault`, `AC-F009-2 refuses a body that does not match, naming fields and not values`, `AC-F009-2 /config.json serves the BuildBase ids setup saved` (`routes/setup/setup.test.ts`).
- Step 3: `setupOf(env, logger).claimFirstAdmin(userId, correlationId)`, for T-014's sign-in: after setup, the first person becomes the only instance admin and `tokenRetiredAt` is set in the same versioned change, so of concurrent sign-ins exactly one wins; from then on SETUP_TOKEN answers 403 `setup.token_retired` even when right, and only an instance admin may rerun setup (403 `setup.not_instance_admin` for others). Decisions about who may set up read D1, not the cache. Tests: `AC-F009-3 accepts only the configured token, compared in constant time`, `AC-F009-3 never works once an instance admin exists, even when it is right`, `AC-F009-3 the first person to sign in after setup becomes instance admin; nobody after`, `AC-F009-3 of two people signing in at once, exactly one becomes admin`, `AC-F009-3 the first person to sign in becomes instance admin, and SETUP_TOKEN stops working` (signs in through the fake's code exchange with the client secret read back from the vault), `AC-F009-4 setup can be rerun only by an instance admin, never with the token again`, and the feature's integration test `AC-F009-1 AC-F009-2 AC-F009-3 AC-F009-4 the full first-run path with the fake BuildBase`. F-009 stays incomplete until T-019 builds the setup screen.
- Judgment calls and files outside the lists (CR-025): `src/http/fixtures/http.ts` (`testApp` marks its app as set up unless `setup: "stored"`) and the exact path list in `src/http/openapi/openapi.test.ts` (same strength); setup routes are `public` with the token or admin check in the handler; BuildBase is called with `fetch` from the setup folder until T-014's facade exists, and the token exchange depends on CR-009; CR-023 (`/health`) left to T-072. No Cloudflare resource was created or changed; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: no policy numbers (HTTP status codes only). 04 pass: bodies by the routes' zod schemas (strict), BuildBase's answers by zod, the stored state by `setupStateSchema`, the secrets read from the environment by zod. 05 pass: every throw is an AppError with a registered code (`setup.*` new, else `dependency.unavailable`, `auth.signed_out`, `vault.*`); the one `catch` that does not rethrow is a lost first-admin race, which reads the winner. 06 pass: two info lines through the request logger, with no token, secret or id values (asserted). 07 pass (largest source file 149 lines, largest test 240; kebab-case). 08 pass. 09 pass (`zod`, `hono`, `@hono/zod-openapi` only).
- CL-ARCH: 01 pass (lint boundaries; D1 only through `@ce/db`). 02 pass with CR-025: new files under `apps/api/src/platform/setup/**` and `apps/api/src/http/routes/setup/**`; edited `src/http/routes/index.ts` (May edit), `apps/api/openapi.json`, TASKS.md and CHANGE-REQUESTS.md (always editable), and two test files (CR-025). 03 pass: wired by one `register` line, one `api.use` line and the config source in `routes/index.ts`; storage through the vault and settings services. 04 pass with CR-025 item 3 (BuildBase calls with `fetch`, to move into T-014's facade). 05 pass: every query through `db.forInstance()`. 06 pass: each state change emits `setting.changed` with its audit entry in one batch. 07 n/a. 08 pass (only new paths; `/config.json` keeps its fields).
- CL-TEST: 01 pass (AC-F009-1..4 each have tests named with their id). 02 pass: local D1 and KV, the fake BuildBase from `@ce/testing` behind a stubbed `fetch` that fails any other host, a `FakeClock`, a random SETUP_TOKEN and MASTER_KEY per run. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (wrong, missing and retired tokens, refused and unreachable BuildBase, bad URL, broken vault, races, admin and non-admin reruns). 05 pass (nothing skipped or weakened).
- CL-SEC: 01 pass: the two setup routes are `public` in the registry with SETUP_TOKEN or instance-admin checks in the handler (tested both ways); every other route still declares its permission and is closed by the gate before setup. 02 pass: the client secret and API token exist only in the vault; tests assert no answer, log, audit entry, setting or event contains them or the setup token. 03 n/a (no webhook). 04 n/a. 05 n/a. 06 pass: outside calls only to the BuildBase URL the instance admin enters (https), asserted by the stubbed `fetch`.

### T-014 Sign-in and sessions on the Worker

**Status:** done

Kind: backend. Size: M. Features: F-011. Depends on: T-013. Completes: F-011.

The BuildBase facade: code exchange, session cookie, session cache, service session, permission and recent-sign-in guards.

Steps:

1. Facade module that alone imports `@buildbase/sdk` (root entry) and `@buildbase/sdk/server` (CR-011).
2. POST /v1/auth/verify, GET /v1/auth/session, POST /v1/auth/signout.
3. requirePermission and requireRecentSignIn middleware used by the route registry.

Creates: `apps/api/src/platform/buildbase/**`, `apps/api/src/http/routes/auth/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/http/registry.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 220 Workers tests in workerd on local D1 and KV (34 new in `src/http/routes/auth/auth.test.ts`, `src/http/routes/auth/guards.test.ts`, `src/platform/buildbase/http.test.ts`, `permissions.test.ts`, `service-session.test.ts`), `packages/db` 33 unit + 11 Workers, `packages/core` 61, `@ce/testing` 26, `@ce/config` 218; budget 230 KB gzip of 3072 KB.
- CR-011 is unanswered, so the facade does not import `@buildbase/sdk` at all and the lint rule is unchanged: `src/platform/buildbase/http.ts` calls the routes the SDK 1.2 calls, with the same paths, headers and bodies (the T-004 spike's workaround): the code exchange `POST /api/v1/auth/token` (the pinned hono example's `exchangeCode`), the profile `GET /api/v1/public/profile` with `x-session-id`, sign-out `POST /api/v1/public/logout` (`AuthApi.logout`), the workspace, its members and the org settings (the three reads of `permissions.check`, resolved in `permissions.ts` as the SDK's `resolvePermissions` does for the org's own keys), and the service-session exchange (CR-009). Every answer is parsed with zod; a 401 on a session route is `auth.signed_out`, anything unreadable or unreachable `dependency.unavailable`. Tested against the fake BuildBase from `@ce/testing` behind a stubbed `fetch` that fails any other host.
- Step 1: `src/platform/buildbase/` is the facade: `buildBaseOf(env, logger)` reads BuildBase's public details from the setup state and the client secret and org API token from the instance vault (CR-025 item 4), with every call carrying the correlation id. `sessions.ts`: `start` (code exchange, profile, sign-in time), `validate` (KV cache `session-cache.ts`, keyed by a SHA-256 of the session id, trusted for SESSION_CACHE_SECONDS, then BuildBase again; a 401 forgets the session), `access` (per workspace, cached as long), `end`, `isRecent` (RECENT_SIGNIN_FOR_SENSITIVE_MINUTES). `service-session.ts`: the service session from the org-token exchange, cached in isolate memory, renewed once less than SESSION_CACHE_SECONDS is left, concurrent callers sharing one exchange. Tests: `AC-F011-3 background work uses a service session from the org-token exchange, never a user's session`, `AC-F011-3 is cached, and renewed once less than SESSION_CACHE_SECONDS of it is left`, `AC-F011-3 callers asking at the same time share one exchange`, `AC-F011-3 a refused org API token answers buildbase.api_token_refused, and nothing is cached`, `AC-F011-3 reads the org API token setup saved in the vault, and calls only BuildBase`; `AC-F011-2 reads answers with or without BuildBase's data envelope`, `AC-F011-2 a 401 on a session route signs the person out`, `answers dependency.unavailable when BuildBase cannot be reached, fails, or answers nonsense`, `AC-F011-1 a refused code or client answers auth.sign_in_failed`, and four `AC-F011-2` tests of `resolveAccess` (`permissions.test.ts`). AC-F011-3 runs on the fake's assumed route until BuildBase answers CR-009 (status updated); only `http.ts` `serviceSession` changes then.
- Step 2: `src/http/routes/auth/`: `POST /v1/auth/verify` (public; JSON `{ code }`; swaps it with the vault's client secret, claims the first instance admin through `setupOf(...).claimFirstAdmin`, sets `__Host-ce_session` HttpOnly, Secure, SameSite=Lax, path `/`), `GET /v1/auth/session` (public; 401 without a live session) and `POST /v1/auth/signout` (public; ends the session at BuildBase, forgets it, clears the cookie); both answers carry `{ session: { user, sessionId, signedInAt, instanceAdmin } }` (the session id is for the app's BuildBase provider, spike gap 4). A session BuildBase ended answers 401 and clears the cookie. `openapi.json` regenerated. Tests: `AC-F011-1 swaps the hosted sign-in code for a session and sets an HttpOnly, Secure, SameSite=Lax cookie`, `AC-F011-1 refuses a code that is used or unknown, and sets no cookie`, `AC-F011-1 takes the code only as JSON, so a cross-site form cannot sign someone in`, `AC-F011-1 only the first person to sign in after setup becomes instance admin`, `AC-F011-1 never writes the session id or the client secret to logs or KV`, `AC-F011-2 checks the session with BuildBase at most once per SESSION_CACHE_SECONDS`, `AC-F011-2 a 401 from BuildBase signs the user out and clears the cookie`, `AC-F011-2 answers 401 without a cookie or with a session BuildBase does not know`, `AC-F011-2 a session whose cache entry is gone is checked again, and its sign-in time is unknown`, `AC-F011-2 ends the session at BuildBase, forgets it and clears the cookie`, `signing out without a session is not an error` (`auth.test.ts`).
- Step 3: `src/http/registry.ts`: `defineRoute` takes `recentSignIn: true` for a sensitive route (marked `x-recent-sign-in` in the API document) and runs `setRecentSignInGuard`'s guard after the permission guard; both default to refusing. `src/http/routes/index.ts` installs `requirePermission`, `requireRecentSignIn` and the session-based caller resolver `sessionCaller` (CR-022, CR-024) from `routes/auth/guards.ts` (also exported as Hono middleware). `requirePermission`: a live session, then `instance_*` keys need an instance admin, any other key is a workspace permission checked with BuildBase for the workspace named in `X-Workspace-Id` (403 `auth.forbidden` naming the key; 400 without the header). The resolver maps the BuildBase workspace to our `ws_` id through a workspace directory that T-015 installs (until then `auth.workspace_not_provisioned`). Tests: `AC-F011-2 CL-SEC-01 a protected route answers 401 without a live session`, `AC-F011-2 checks the workspace permission with BuildBase, at most once per SESSION_CACHE_SECONDS`, `CL-SEC-01 refuses a member without the permission, and someone who is not a member`, `CL-SEC-01 a workspace route needs the workspace named, in BuildBase's id format`, `a workspace that is not provisioned yet cannot be acted in`, `CL-SEC-01 instance permissions need an instance admin, not a workspace role`, `AC-F011-4 sensitive routes require a sign-in within RECENT_SIGNIN_FOR_SENSITIVE_MINUTES`, `AC-F011-4 the permission is checked as well, and the route is marked in the API document`, `AC-F011-2 the caller is the signed-in person, in our workspace for the one the request names`, `CL-SEC-01 a caller has no workspace unless the request names one they belong to and it is provisioned` (`guards.test.ts`). The Playwright sign-in flow of F-011's testing note needs the app (T-019).
- Judgment calls and files outside the lists (CR-026): `src/http/middleware/cors.ts` (allows `X-Workspace-Id`), `src/http/openapi/openapi.test.ts` (exact path list), `src/http/routes/events/events.test.ts` (pinned the pre-T-014 resolver; now pins `sessionCaller`, same strength); RECENT_SIGNIN_FOR_SENSITIVE_MINUTES is read as the constant (no instance section yet); setup's credential test still calls BuildBase itself; `src/spike/**` left. No new Worker variable or secret. No Cloudflare resource was created or changed; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: SESSION_CACHE_SECONDS and RECENT_SIGNIN_FOR_SENSITIVE_MINUTES from `@ce/core/constants`; the other numbers are HTTP statuses, unit conversions and KV's 60-second minimum. 04 pass: bodies by the routes' zod schemas (strict), every BuildBase answer by zod, the cache entries by zod, `X-Workspace-Id` by its schema. 05 pass: every throw is an AppError with a registered code (`auth.sign_in_failed`, `auth.recent_sign_in_required`, `auth.workspace_required`, `auth.workspace_not_provisioned`, `buildbase.api_token_refused` new; `auth.signed_out`, `auth.forbidden`, `dependency.unavailable`); the catches clear the cookie or the cache and rethrow. 06 pass: one info line on sign-in (instance admin yes or no), no session id, secret or email (asserted). 07 pass (largest source file 201 lines, largest test 216; kebab-case). 08 pass. 09 pass (`hono`, `@hono/zod-openapi`, `zod` only; no SDK import).
- CL-ARCH: 01 pass (lint boundaries; no `@buildbase/sdk` entry imported, CR-011). 02 pass with CR-026: new files under `apps/api/src/platform/buildbase/**` and `apps/api/src/http/routes/auth/**`; edited `src/http/routes/index.ts` and `src/http/registry.ts` (May edit), `apps/api/openapi.json`, TASKS.md and CHANGE-REQUESTS.md (always editable), and the three files of CR-026. 03 pass: wired by one `register` line and three guard installs in `routes/index.ts`; T-015 plugs in through `setWorkspaceDirectory`. 04 pass: BuildBase is reached only from the facade folder (with the CR-011 workaround). 05 pass: D1 only through the setup store and the vault (`db.forInstance()`). 06 pass: the first-admin claim goes through setup's versioned, audited change with `setting.changed`; sessions live in KV only. 07 n/a. 08 pass (only new paths and an added CORS header).
- CL-TEST: 01 pass (AC-F011-1..4 each have tests named with their id; F-011 complete). 02 pass: local D1 and KV, the fake BuildBase behind a stubbed `fetch`, a `FakeClock` for the facade, random SETUP_TOKEN and MASTER_KEY. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (cached, stale, evicted and revoked sessions, refused codes and clients, missing, malformed, foreign and unprovisioned workspaces, instance keys, stale sign-ins, refused and unreachable BuildBase, concurrent service-session callers). 05 pass (nothing skipped or weakened; the events test now pins the installed resolver).
- CL-SEC: 01 pass: every route still declares its permission; the three auth routes are `public` (sign-in cannot need a session; the session read and sign-out check the cookie themselves); sensitive routes declare `recentSignIn: true` and are refused after RECENT_SIGNIN_FOR_SENSITIVE_MINUTES (tested). 02 pass: the client secret and API token are read from the vault only for the one call; KV holds a hash of the session id, never the id; logs and KV checked for the session id and client secret. 03 n/a (no webhook). 04 n/a. 05 n/a. 06 pass: outside calls only to the BuildBase URL setup saved, asserted by the stubbed `fetch`.

### T-015 BuildBase webhooks, provisioning and permissions

**Status:** done

Kind: backend. Size: M. Features: F-012. Depends on: T-014. Completes: F-012.

Verified webhook receiver, workspace provisioning and archiving, and the permission catalogue.

Steps:

1. POST /v1/webhooks/buildbase with signature and replay checks.
2. Handlers for workspace and membership events.
3. Write docs/permissions.md listing every custom permission key and the BuildBase console steps.

Creates: `apps/api/src/platform/provisioning/**`, `apps/api/src/http/routes/webhooks/buildbase/**`, `docs/permissions.md`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] documented

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 247 Workers tests in workerd on local D1 and KV (27 new in `src/platform/provisioning/signature.test.ts` and `src/http/routes/webhooks/buildbase/{provisioning,verification,members,permissions}.test.ts`), `packages/core` 61, `packages/db` 33 unit + 11 Workers, `@ce/testing` 26, `@ce/config` 218; budget 235 KB gzip of 3072 KB.
- CR-011 is unanswered, so the lint rule is unchanged and no SDK entry is imported: `src/platform/buildbase/webhook-signature.ts` checks signatures with Web Crypto exactly as the SDK 1.2 `verifyWebhookSignature` does (minified source read: `sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>">`, hex in either case, timestamp within the window either side of now; `crypto.subtle.verify` compares in constant time). Compatibility: every test delivery is signed by `@ce/testing`'s `signWebhook`, which `packages/testing/test/webhooks.test.ts` shows the real SDK verifier accepts and rejects in the same cases. Tests: `AC-F012-4 accepts a delivery signed as BuildBase signs it, in either hex case`, `AC-F012-4 calls a delivery without a signature or timestamp unsigned`, `AC-F012-4 refuses a changed body, another secret and malformed headers`, `AC-F012-4 calls a delivery signed outside WEBHOOK_REPLAY_WINDOW_SECONDS expired, either side of now` (`signature.test.ts`). CR-011's status updated.
- Step 1: `POST /v1/webhooks/buildbase` (`src/http/routes/webhooks/buildbase/receive.ts`, public, no body schema so nothing parses before the check) runs `src/platform/provisioning/receiver.ts`: the signing secret from the instance vault (`buildbase.webhook_secret`; 503 `webhook.not_configured` without one), the signature and timestamp (401 `webhook.unsigned`, `webhook.signature_invalid`, `webhook.expired` past WEBHOOK_REPLAY_WINDOW_SECONDS, each logged as a warn line with the code only), then the body by zod (`delivery.ts`), then a delivery handled before (its id marked in `processed_events`, instance-wide, handler `webhooks.buildbase`, in the same batch as the change) answers 200 `duplicate` and changes nothing. `PUT /v1/webhooks/buildbase/secret` (`instance_settings.update`, `recentSignIn: true`) lets the instance admin save the secret, answered masked only. `openapi.json` regenerated. Tests: `AC-F012-4 CL-SEC-03 rejects an unsigned delivery, logs it and changes nothing`, `AC-F012-4 CL-SEC-03 rejects a forged signature, a wrong secret and a changed body`, `AC-F012-4 rejects a delivery signed more than WEBHOOK_REPLAY_WINDOW_SECONDS ago`, `AC-F012-4 a delivery replayed within the window is acknowledged once and changes nothing more`, `CL-SEC-02 never logs the body, the signature or the secret`, `answers 400 for a signed delivery that does not name its workspace, and stores nothing`, `acknowledges events it does not act on, and stores nothing`, `answers 503 until a secret is saved`, `CL-SEC-01 an instance admin saves it to the vault; it is never answered or stored in clear`, `CL-SEC-01 is a sensitive route: it needs a recent sign-in` (`verification.test.ts`).
- Step 2: `src/platform/provisioning/changes.ts`. `workspace.created` provisions once: the instance-wide directory entry (`workspace_directory:<BuildBase id>` in `settings`, whose unique index makes a second provisioning fail), the workspace's `workspace` record (BuildBase id, active, provisioned at), an audit entry and `workspace.provisioned` in one batch with the delivery mark. `workspace.deleted` archives: the record replaced at the next version (archived at), an audit entry and `workspace.archived`. The member events emit `member.role_changed` version 2 (joined, left, role changed; the BuildBase user id, as callers carry it), defined in `EVENT_CATALOG_VERSIONS` in `packages/core/src/events/catalog.ts`. `routes/index.ts` installs the D1-backed directory (`provisionedWorkspaces`, CR-026): a BuildBase workspace maps to our `ws_` id only while active, so an archived workspace's routes answer 403 `auth.workspace_not_provisioned`; `isWorkspaceActive` is exported for background work. Tests: `AC-F012-1 a verified workspace.created provisions the workspace's settings and defaults`, `AC-F012-1 provisions exactly once, however often and however it is delivered`, `AC-F012-1 two deliveries at the same time provision one workspace`, `AC-F012-1 members can act in the workspace once it is provisioned, not before`, `CL-EVENT-04 the events carry the delivery's correlation id`, `AC-F012-2 archives the workspace and stops its work: no request can act in it any more`, `AC-F012-2 archives once; a workspace we never provisioned is ignored` (`provisioning.test.ts`); `a member added, changed and removed in BuildBase is announced in our workspace`, `CL-EVENT-03 a membership delivery sent again is handled once`, `ignores a role change to the same role, and members of workspaces we do not run`, `answers 400 when a membership delivery names no member or role` (`members.test.ts`). AC-F012-2's stopping of mailboxes, sequences and research is, today, the workspace leaving the directory plus `workspace.archived` and `isWorkspaceActive`; those features do not exist yet, and CR-027 asks their tasks to consume the event.
- Step 3: `docs/permissions.md`: the six keys the routes check (four workspace keys with their default grants for Owner, Admin, Member and Reviewer; `instance_settings.read` and `instance_settings.update` instance-admin only), proposed keys for the REFERENCE.md rows without routes yet, the role mapping, the BuildBase console steps (custom permissions, role grants, the webhook endpoint and its events, saving the signing secret) and what each webhook does. Tests: `AC-F012-3 lists exactly the permission keys the routes check` (reads the doc's first table and the routes' `x-permission`), `AC-F012-3 checks its key through BuildBase: refused without it, let through with it` (every protected route, in a workspace provisioned by a signed webhook: a member without the key gets 403 naming it and BuildBase was asked; a member with it, or the instance admin for `instance_*`, gets past the guard) (`permissions.test.ts`).
- Judgment calls and files outside the lists (CR-027): `src/platform/buildbase/webhook-signature.ts` (the facade's check) and `src/http/openapi/openapi.test.ts` (exact path list); a workspace is kept as two `settings` rows, not a table; `member.role_changed` v2 is kept outside `EVENT_CATALOG` and reached with `getEvent`; the secret route is new; the webhook data shapes are read from several places because SDK 1.2 does not type them; duplicates answer 200. No new Worker variable or secret (the signing secret is in the vault). No Cloudflare resource was created or changed; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: WEBHOOK_REPLAY_WINDOW_SECONDS from `@ce/core/constants`; the other numbers are unit conversions and hex arithmetic. 04 pass: the webhook headers by format, the body and every field of `data` by zod, the stored rows by `directoryEntrySchema` and `workspaceRecordSchema`, the secret body by its strict schema. 05 pass: every throw is an AppError with a registered code (`webhook.unsigned`, `webhook.signature_invalid`, `webhook.expired`, `webhook.not_configured`, `webhook.invalid_payload` new; `resource.conflict`, `resource.not_found`, `auth.signed_out`); the catches turn a lost race into `duplicate`, a missing secret into 503 and a bad JSON body into 400, rethrowing anything else. 06 pass: two info lines and one warn line, with the event name, outcome or error code only (asserted: no body, signature or secret). 07 pass (largest source file 235 lines, largest test 189; kebab-case). 08 pass. 09 pass (`zod`, `@hono/zod-openapi` only).
- CL-ARCH: 01 pass (lint boundaries; no `@buildbase/sdk` entry imported, CR-011). 02 pass with CR-027: new files under `apps/api/src/platform/provisioning/**`, `apps/api/src/http/routes/webhooks/buildbase/**` and `docs/permissions.md`; edited `src/http/routes/index.ts` and `packages/core/src/events/catalog.ts` (May edit), `apps/api/openapi.json`, TASKS.md and CHANGE-REQUESTS.md (always editable), and the two files of CR-027. 03 pass: wired by one `register` line and one `setWorkspaceDirectory` line in `routes/index.ts` and one catalog entry. 04 pass: nothing outside is called (the webhook is inbound). 05 pass: D1 only through the scoped repositories (`forInstance` for the directory and delivery marks, `forWorkspace` for the record, audit and events). 06 pass: every change and its event commit in one batch with the delivery mark; no handler calls another. 07 n/a. 08 pass (only new paths, a new event version and new exports).
- CL-TEST: 01 pass (AC-F012-1..4 each have tests named with their id; F-012 complete except as noted for AC-F012-2's future consumers). 02 pass: local D1 and KV, the fake BuildBase behind a stubbed `fetch`, deliveries signed by `@ce/testing`, a `FakeClock` for the facade and provisioning, random SETUP_TOKEN and MASTER_KEY. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (provision, repeat, race, archive, re-archive, unknown workspace, member joined, left, changed, same role, archived workspace, missing fields, unsigned, forged, tampered, stale, replayed, no secret, ignored events). 05 pass (nothing skipped or weakened; `openapi.test.ts` keeps its exact path list).
- CL-SEC: 01 pass: the receiver is `public` (BuildBase signs, it cannot sign in) and the secret route declares `instance_settings.update` with `recentSignIn: true` (tested). 02 pass: the signing secret is in the vault only, answered masked, absent from logs, D1 rows and the audit log (asserted). 03 pass: verified before parsing, stale and repeated deliveries rejected or acknowledged without side effects (tested). 04 pass: webhook data is read as data by zod, never executed. 05 n/a. 06 pass (no outbound call).
- CL-EVENT: 01 pass: `member.role_changed` version 2 is registered with a strict zod schema (`getEvent("member.role_changed", 2)` parses every emitted payload in `members.test.ts`); `workspace.provisioned` and `workspace.archived` reuse version 1. 02 pass: names unchanged; payloads carry ids and roles only. 03 pass: the receiver is idempotent through `processed_events` (redelivery tests for provisioning and membership). 04 pass: events carry the request's correlation id (tested); they have no cause inside our system, so `causationId` is null. 05 pass: v1 of `member.role_changed` stays registered and readable; v2 is a new version.

### T-016 Ownership and sharing

**Status:** done

Kind: backend. Size: M. Features: F-013. Depends on: T-015. Completes: F-013.

Resource scopes, the visibility resolver and member-leave transfers.

Steps:

1. resource_scopes schema and resolver.
2. Transfer API for a leaving member's items.
3. Audit private-mailbox reads.

Creates: `apps/api/src/platform/ownership/**`, `packages/db/src/schema/ownership.ts`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- `pnpm verify` green on 2026-11-15: `apps/api` 271 Workers tests in workerd on local D1 and KV (24 new in `src/platform/ownership/{visibility,store,departures}.test.ts` and `src/platform/ownership/http/ownership-api.test.ts`), `packages/core` 61, `packages/db` 33 unit + 11 Workers, `@ce/testing` 26, `@ce/config` 218; budget 241 KB gzip of 3072 KB.
- Step 1: `packages/db/src/schema/ownership.ts` adds `resource_scopes` (workspace_id null for instance resources, created_at, updated_at, resource_type, resource_id, owner_id as the BuildBase user id, scope `personal`, `shared` or `instance`, state `active`, `awaiting_transfer` or `awaiting_reconnection`; primary key type and id; indexes `(workspace_id, resource_type, resource_id)`, `(workspace_id, owner_id, state)`, `(workspace_id, state, resource_id)`), migration `0002_ownership.sql` generated by drizzle-kit and locked. `apps/api/src/platform/ownership/`: the kinds and their allowed scopes (`resource-types.ts`: mailbox, where personal means private, persona, offer, provider_app), `claimResource` for the features that create resources, and the resolver `accessTo` (`visibility.ts`): instance and shared resources are `full` for every member, personal ones `full` for their owner only, a private mailbox is `metadata` to an admin (holder of `ownership.manage`), or `audited` when the workspace's `private_mailboxes` setting allows it, and a workspace's rows are never seen from another workspace. `GET /v1/resources?type=` (`resources.read`) answers one page (RESOURCES_PAGE_SIZE, new constant) of the workspace's and the instance's resources of a kind, with the caller's access to each. Tests: `AC-F013-1 answers every scope, for every kind, viewer, role and setting` (4 kinds x 3 scopes x 8 viewers, against a table written out in the test), `AC-F013-1 personal items are seen by their owner only; shared and instance ones by everyone`, `AC-F013-1 a workspace's resources are never seen from another workspace; instance ones are`, `AC-F013-1 visibleTo keeps what the viewer may see, with their access` (`visibility.test.ts`); `AC-F013-1 lists the workspace's and the instance's resources a member may see`, `AC-F013-1 pages through RESOURCES_PAGE_SIZE at a time, by id, across workspace and instance`, `refuses a scope the kind cannot take, and instance scope inside a workspace` (`store.test.ts`); `AC-F013-1 answers what each member may see of each resource` (owner, admin, two members and a reviewer, keys granted by the fake BuildBase, `ownership-api.test.ts`).
- Sharing (AC-F013-2): `PUT /v1/resources/{type}/{id}/scope` (`resources.share`) lets the owner switch personal and shared; the row changes in place (same id, no new row), an audit entry records before and after, someone who may not see the resource gets 404 and anyone else 403 `ownership.not_owner`; un-sharing asks the `resourceUsage` checks and answers 409 `ownership.in_use` naming the users. Tests: `AC-F013-2 sharing changes the scope in place, without copying, and is audited`, `AC-F013-2 un-sharing is refused while a campaign uses the item; sharing is not`, `AC-F013-2 only the owner changes the scope; others are refused or not told it exists`, `refuses a scope the kind cannot take` (`store.test.ts`); `AC-F013-2 the owner shares and un-shares in place; others cannot` (`ownership-api.test.ts`).
- Step 2 (AC-F013-3): the handler `ownership.member_departures` on `member.role_changed` (version 2; version 1 has no departures) sets everything a member who left owns to `awaiting_transfer` (mailboxes are disconnected: not `active`) with an audit entry, in the batch with its processed mark; a member who rejoins first takes their items back. `GET /v1/ownership/transfers` and `POST /v1/ownership/transfers` (`ownership.manage`; the POST needs a recent sign-in) list the waiting items and give one leaver's items to the member the admin picks: mailboxes become `awaiting_reconnection`, everything else `active`, audited; the leaver or another departed member is refused (422), a person with nothing waiting is 404. Tests: `AC-F013-3 a member who left has their items wait for a new owner, mailboxes disconnected`, `CL-EVENT-03 handles a redelivered departure once`, `AC-F013-3 a member who comes back before the transfer takes their items back`, `changes nothing for a role change, or for version 1` (`departures.test.ts`); `AC-F013-3 when a member leaves, an admin picks who receives their items; mailboxes await reconnection` (a signed `workspace.member_removed` webhook, its event run through the Worker's handlers, then the API), `CL-SEC-01 the transfer needs a recent sign-in` (`ownership-api.test.ts`).
- Step 3 (AC-F013-4): the workspace settings section `private_mailboxes` (`adminsCanReadContent`, default false) and `authorizeContentRead`, which the inbox (T-034) calls before returning content: the owner and shared mailboxes read freely, an admin is refused 403 unless the setting allows it, and then each read writes an audit entry (`private_content.read`, actor, mailbox); anyone else gets 404. Tests: `AC-F013-4 is never returned to admins unless the setting allows it, and each such read is audited`, `AC-F013-4 a shared mailbox's content is every member's, with no audit` (`store.test.ts`), `AC-F013-4 admins see a private mailbox's existence, never its content unless the setting allows (audited)` (`visibility.test.ts`), `AC-F013-4 admins see private content only once the workspace setting allows it` (the setting changed through `PUT /v1/settings/private_mailboxes`, `ownership-api.test.ts`). Mailbox threads do not exist yet, so no route returns content today.
- Judgment calls and files outside the lists (CR-028): drizzle-kit's `meta/_journal.json` and `meta/0002_snapshot.json`; `packages/core/src/constants/table.ts` (RESOURCES_PAGE_SIZE, also in CONSTANTS.md and the constants module); the exact lists in `packages/db/test/{workers/migrations,repository,migrations}.test.ts`, `apps/api/src/events/registry.test.ts` and `apps/api/src/http/openapi/openapi.test.ts` (the migration guard's cases are unchanged but now take their numbers from the journal); `docs/permissions.md` (three new keys and what a departure does). Routes live in `src/platform/ownership/http/`; the settings section is defined from `routes/index.ts`. A non-member recipient is not refused (the facade cannot ask BuildBase about another person's membership); F-013 lists no events, so sharing and transfers are audited only. No new variable or secret; no Cloudflare resource created or changed; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: RESOURCES_PAGE_SIZE and RECENT_SIGNIN_FOR_SENSITIVE_MINUTES from `@ce/core/constants`; no other policy numbers. 04 pass: query, params and bodies by strict zod schemas, the event payload by the catalog's schema, the setting by its section schema. 05 pass: every throw is an AppError with a registered code (`ownership.unknown_resource_type`, `ownership.scope_not_allowed`, `ownership.not_owner`, `ownership.in_use`, `ownership.not_awaiting_transfer`, `ownership.invalid_recipient` new; `resource.not_found`, `resource.conflict`, `auth.forbidden`, `auth.signed_out`); the one catch (`ownership.manage` probe) turns only `auth.forbidden` into false and rethrows the rest. 06 pass: no logging added. 07 pass (largest source file 197 lines, largest test 283; kebab-case). 08 pass. 09 pass (`zod`, `@hono/zod-openapi`, `drizzle-orm` through `@ce/db` only).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-028: new files under `apps/api/src/platform/ownership/**` and `packages/db/src/schema/ownership.ts`; edited `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts` (May edit); the new migration, its lock, `apps/api/openapi.json`, CONSTANTS.md, the constants module, TASKS.md and CHANGE-REQUESTS.md (always editable); and the CR-028 files. 03 pass: one schema export, two `register` lines, one settings `define` line and one `.on(...)` line. 04 pass: nothing outside is called beyond the facade's existing permission check. 05 pass: D1 only through `forWorkspace` and `forInstance`; the instance resources are the only instance-wide reads. 06 pass with CR-028: the departure change commits with the handler's processed mark; sharing and transfers emit no event because F-013 lists none (audited instead). 07 n/a. 08 pass: only new paths, a new table and new exports.
- CL-TEST: 01 pass (AC-F013-1..4 each have tests named with their id; F-013 complete). 02 pass: local D1 and KV, the fake BuildBase behind a stubbed `fetch`, webhooks signed by `@ce/testing`, a FakeClock for sessions and the event runtime, random ids. 03 n/a. 04: the Workers pool does not measure coverage for `apps/api`; review finds every module and branch exercised (every resolver combination, paging, instance rows, share, unshare, in use, not owner, hidden, wrong scope, leave, redelivery, rejoin, role change, version 1, transfer, bad recipient, nothing waiting, stale sign-in, audited and refused content reads). 05 pass (nothing skipped or weakened; the edited exact lists only gained the new entries).
- CL-SEC: 01 pass: the four routes declare `resources.read`, `resources.share` or `ownership.manage` (listed in docs/permissions.md, checked by T-015's test against BuildBase); the transfer has `recentSignIn: true` (tested). 02 pass: no secrets involved; audit rows hold ids and scopes only. 03 n/a (no webhook added). 04 pass: nothing untrusted is executed. 05 pass: a private mailbox is invisible to members and `metadata` only to admins unless the audited setting allows content (tested on D1 and through the API). 06 pass (no outbound call).
- CL-DATA: 01 pass: new `0002_ownership.sql` only, locked; the guard and the Workers migration test apply both from empty. 02 pass: `resource_scopes` has workspace_id, created_at, updated_at and indexes starting with workspace_id (checked by the Workers migration test). 03 pass: `CL-DATA-03 the list views read through an index starting with workspace_id` runs EXPLAIN QUERY PLAN on the visible list (member and admin, workspace and instance) and the pending transfers list. 04 pass: no new id; rows are keyed by the resource's own registered id. 05 pass: no large content.

### T-017 Design system package

**Status:** done

Kind: frontend. Size: L. Features: F-014. Depends on: T-001. Completes: F-014.

Build @ce/ui from the Cold Email System design system (design/system): tokens, self-hosted fonts, the shadcn/ui components from BuildBase's admin-dashboard restyled through the token mapping, the product's own components, and the Lucide icon set.

Steps:

1. Generate tokens.css (light and dark) from design/system/tokens.json; copy the woff2 fonts with their OFL licences; port design/system/components.css.
2. Add design/system/assets/Code/shadcn-theme.css to the Tailwind v4 entry so shadcn variables resolve to the tokens; dark mode via data-theme on html.
3. Port the shadcn components the app needs from the pinned admin-dashboard (button, input, select, checkbox, radio-group, switch, tabs, dialog, sheet, dropdown-menu, popover, command, tooltip, table and the data-table pieces, sonner) and restyle each to match its design-system preview.
4. Write the product components: Letter, Evidence, AnnotatedLetter, StatusChip, ListRow, StepList, ActivityLog, WhyDisclosure, NotificationCenter, Banner, EmptyState, ErrorPage, FileDrop, SegmentedControl.
5. Export the 38 Lucide 1.64.0 icons by meaning (design/system/components/Icons) from one icons module; no other icon set.
6. Accessibility tests and a gallery route in development builds showing every component in both themes.

Creates: `packages/ui/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- `pnpm verify` green on 2026-11-15 (`@ce/ui` 54 unit tests in jsdom; everything else unchanged: `apps/api` 271 Workers tests, budget 241 KB gzip of 3072 KB, app budget skipped until T-019). `pnpm --filter @ce/ui test:e2e` green: 16 browser checks in Chromium (Playwright 1.63.0, the preinstalled browsers); it is not part of `pnpm verify` yet (CR-030).
- Step 1 (AC-F014-1, AC-F014-2): `scripts/styles-source.mjs` generates `src/tokens/tokens.css` from `design/system/tokens.json` (colours and shadows on `:root, [data-theme="light"]` and `[data-theme="dark"]` with `color-scheme`, spacing, radius, sizing, motion, z-index, breakpoints and font families on `:root`, durations to 0.01ms under reduced motion, one class per type style with Newsreader's optical size), `src/tokens/values.gen.ts` (colour values per theme, plus the icon size and stroke and the tooltip delay read from the Icons and Tooltip guides), and Prettier-formatted copies of `components.css` and the shadcn mapping; `pnpm --filter @ce/ui generate` rewrites them. Fonts: `scripts/subset-fonts.sh` fetched both variable TTFs from the pinned google/fonts commit and subset them to Latin and Latin Extended as woff2 (fonttools, dev-only, variable axes kept): `fonts/HankenGrotesk-Variable.woff2` (48 KB), `fonts/Newsreader-Variable.woff2` (208 KB) with both `OFL-*.txt`; `src/styles/fonts.css` loads them by relative URL with `font-display: swap`. Tests: `AC-F014-1 tokens.css and the copied styles are current with design/system`, `AC-F014-1 every colour and shadow token has a light and a dark value, keyed on data-theme`, `AC-F014-1 spacing, radius, sizing, motion and type come from tokens.json`, `AC-F014-1 the Tailwind entry loads the tokens, then the shadcn mapping and components`, `AC-F014-1 applyTheme switches the theme on <html>` (`test/tokens.test.ts`); `AC-F014-2 ... is a woff2 file bundled in the package` (x2), `AC-F014-2 ships both SIL Open Font Licences beside the fonts`, `AC-F014-2 @font-face loads only the package's own files, with font-display swap`, `AC-F014-2 no stylesheet in the package loads anything from another host` (`test/fonts.test.ts`); in Chromium `AC-F014-2 loads both fonts from the deployment, and nothing from another host` and `AC-F014-1 the page theme switches every token` (`e2e/gallery.e2e.ts`).
- Step 2: `src/styles/index.css` is the Tailwind v4 entry (`@import "@ce/ui/styles.css"` from the app): Tailwind, tw-animate-css, tokens (unlayered, so they win over Tailwind's theme layer), fonts, `shadcn-theme.css`, then `components.css` and `ui.css` in the components layer so utilities can still adjust them; `@custom-variant dark` follows `data-theme="dark"`, never shadcn's `.dark`.
- Step 3: shadcn/ui ports from the pinned admin-dashboard (`src/components/ui`, `src/components/data-table`; MIT notice in `packages/ui/THIRD_PARTY_NOTICES.md`), restyled onto the design system's `ce-` classes plus `src/styles/ui.css` for the parts components.css has no class for (Radix checkbox, radio, switch, select trigger, overlays, cmdk headings, toasts): button, input and textarea (plus the Letter-family composer textarea), label, field, select, checkbox, radio-group, switch, tabs, dialog, sheet (Drawer), dropdown-menu (Menu), popover, command (with CommandDialog), tooltip, table (with meter and stacked cells), DataTable on TanStack Table (one-column sort with aria-sort, row selection, bulk bar in place of the toolbar, column picker, pagination, skeleton and empty states) and the sonner Toaster. Every user-visible string a component needs (close labels, pagination, captions) is a prop, so the app passes its own messages. Tests: `AC-F014-3 sorts one column, pages, and swaps the toolbar for the bulk bar`, `CL-UI-04 shows skeleton rows while loading and the empty state when there is nothing` and four overlay and input tests (`test/interactions.test.tsx`).
- Step 4 (AC-F014-3): product components Letter (with LetterSlot), Evidence (Mark, EvidenceRef, the check line only when passed), AnnotatedLetter, StatusChip, FilterPill, NavItem (Nav), Notice, ListRow (List), StepList (Step), ActivityLog (ActivityItem), WhyDisclosure, NotificationCenter (NotificationItem), Banner, EmptyState, ErrorPage, FileDrop, SegmentedControl, plus Skeleton and Avatar; links take `asChild` for router links. Tests in `test/components.test.tsx`: `AC-F014-3 Button has primary, secondary, quiet, add and caution, in sm, md and lg`, `AC-F014-3 Field labels its control and wires the hint and error`, `AC-F014-3 StatusChip has the six tones and the quiet style`, `AC-F014-3 FilterPill shows pressed state and a count only when there is one`, `AC-F014-3 NavItem marks the current page and shows waiting work`, `AC-F014-3 Evidence marks the quote, names the source and shows the check only when passed`, `AC-F014-3 Letter sets the body in the Letter family with its subject and slots`, `AC-F014-3 Notice has the agent, caution and neutral variants with actions`; DataTable as above.
- Step 5: `src/icons/` (`@ce/ui/icons`) is the only lucide-react import (pinned 1.64.0): the 38 meanings and their Lucide icons, and `<Icon name>` at 18px with a 1.75 stroke, decorative unless labelled. Tests: `exports exactly the design system's 38 meanings, one Lucide icon each` (parsed from the Icons README), `pins lucide-react 1.64.0, the only icon set`, `draws 18px icons with a 1.75 stroke, decorative unless labelled`.
- Step 6 (AC-F014-4): `@ce/ui/gallery` shows every component in its variants and states, once per theme side by side; T-019 mounts it on a development-only route. `harness/` serves it with Vite (`pnpm --filter @ce/ui gallery`). Unit: `AC-F014-4 the gallery in both themes has no axe violations (structure, names, roles)` (jsdom, contrast left to the browser), `AC-F014-4 ... draws a visible 2px focus ring` (19 selectors), `AC-F014-4 buttons and nav items are at least control-lg (44px) tall`, `AC-F014-4 every text pair meets 4.5:1 in the light/dark theme` (30 pairs), `AC-F014-4 every control edge and chart mark meets 3:1 in the light/dark theme` (`test/a11y.test.tsx`, `test/contrast.test.ts`). Browser, per theme: `AC-F014-4 has no axe violations, colour contrast included, at 375px / 1280px`, `AC-F014-4 every interactive target is at least 44 by 44px`, `AC-F014-4 every keyboard stop draws a visible 2px focus ring` (90 Tab stops), `AC-F014-4 dialog, drawer, menu and command palette pass axe and return focus` (also the select), `CL-UI-06 matches its visual snapshot at 375px / 1280px` (no sideways scroll; baselines in `packages/ui/e2e/snapshots/`, 1% pixel tolerance). Judgment calls (CR-030): controls drawn under 44px get an invisible `control-lg` hit area; DropdownMenu is non-modal by default; Radix Select's aria-hidden is checked by focus containment. `control-border` meets 3:1 only on `surface-panel` in the light theme (CR-029); the test checks what tokens.json promises.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: no policy numbers; design values come from tokens.css or `values.gen.ts`. 04 n/a (no boundary input; the generator reads the committed design files). 05 n/a (no thrown errors in components; the generator throws plain errors at build time only when the design files change shape). 06 pass (no logging). 07 pass (largest source file `data-table.tsx` 176 lines, largest test 212; kebab-case). 08 pass. 09 pass: runtime dependencies `@radix-ui/*`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tailwindcss`, `tw-animate-css`, `lucide-react`, `cmdk`, `sonner`, `@tanstack/react-table`, and react and react-dom as peers, all in D-018; Vite, Playwright, jsdom, Testing Library, axe-core, pixelmatch and pngjs are dev-only.
- CL-ARCH: 01 pass (`@ce/ui` imports nothing internal; lucide-react only in `src/icons`). 02 pass: every new or changed file is under `packages/ui/**`, plus `pnpm-lock.yaml`, TASKS.md and CHANGE-REQUESTS.md (always editable). 03 n/a (no registry; the app wires the gallery route in T-019). 04 to 08 n/a (no providers, D1, events, mailboxes or API).
- CL-TEST: 01 pass (AC-F014-1..4 each have tests named with their id; F-014 complete). 02 pass: no network, fixed sample data, a local Vite server and the preinstalled Chromium. 03 n/a. 04 pass: `vitest --coverage` on `packages/ui/src` 91.7% lines. 05 pass (nothing skipped or weakened).
- CL-UI: 01 pass (`pnpm lint` design-token rule; colours, sizes and shadows only in generated tokens and CSS from tokens). 02 pass: the Letter family only in Letter, AnnotatedLetter, Evidence quotes and the composer textarea; the marker only in Evidence and quoted prospect words in WhyDisclosure. 03 pass: gallery copy and component labels follow the design system's voice (sentence case, verbs on buttons). 04 pass: Skeleton, EmptyState, ErrorPage and Notice exist; DataTable has loading and empty states (tested). 05 pass: axe clean in both themes in Chromium, 44px targets, 2px focus rings, labels on every control. 06 pass: 375px and 1280px snapshots in both themes, no sideways scroll. 07 n/a (no app strings; components take their text as props). 08 n/a (no data fetching).

### T-018 Typed API client

**Status:** done

Kind: frontend. Size: S. Features: F-016. Depends on: T-008. Completes: F-016.

Generate @ce/client from openapi.json and add React Query hook patterns.

Steps:

1. Generator script and generated folder.
2. Hook factory with typed errors and correlation header.
3. Staleness check in `pnpm verify`.

Creates: `packages/client/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- `pnpm verify` green on 2026-11-15 (`@ce/client` 26 tests, 96.9% lines with an 80% floor; everything else unchanged: `apps/api` 271 Workers tests, budget 241 KB gzip of 3072 KB, app budget skipped until T-019). `pnpm --filter @ce/client test:e2e` green: 3 checks in Chromium (Playwright 1.63.0, the preinstalled browsers); not part of `pnpm verify` yet (CR-031 item 3, as CR-030).
- Step 1 (AC-F016-1): `packages/client/scripts/generate.ts` (`pnpm --filter @ce/client generate`, TypeScript run by Node 22's type stripping) reads `apps/api/openapi.json` and writes `src/generated/`: `schemas.ts` (a type per component schema, from `scripts/openapi/schema-to-type.ts`: $ref, enum, const, anyOf/allOf, type lists, objects, arrays, descriptions as JSDoc), `operations.ts` (the `Operations` map: each operation's input `{ path, query, body }`, `inputRequired`, typed output and error statuses; plus the runtime table of method, path, parameters, permission and recent sign-in), `hooks.ts` (`use<OperationId>`: queries for GET, mutations otherwise) and `index.ts`, formatted with the repository's Prettier config. Tests: `AC-F016-1 the committed client is current with openapi.json (if this fails, run: pnpm --filter @ce/client generate)` (checked by appending to a generated file: it failed), `AC-F016-1 regenerates from openapi.json with one command`, `AC-F016-1 a changed openapi.json leaves the committed client stale`, `AC-F016-2 every operation of the API has a typed entry and a hook` (`test/generate.test.ts`), and three `AC-F016-1 maps ...` tests of the schema converter (`test/schema-to-type.test.ts`).
- Step 2 (AC-F016-2, AC-F016-3): `src/http/` `createApiClient({ baseUrl, fetch?, workspaceId?, newCorrelationId? })`; `client.call(id, input?, { signal, correlationId })` fills path parameters (encoded), the query and the JSON body, sends `credentials: "include"`, a fresh `cor_` ULID in `X-Correlation-Id` (made in the client: it may import only types from `@ce/core`) and `X-Workspace-Id` when the app has a workspace. `src/errors/`: `ApiError` (`code`, `kind`, `status`, `details`, `correlationId`, `operationId`, `retryable`, `is(code)`) and `isApiError`; the error envelope is parsed with `zod/mini`; no answer gives `client.network_failed` (retryable), a non-envelope answer `client.unexpected_response` (kind from the status); aborts pass through for React Query. `src/hooks/`: `ApiClientProvider`/`useApiClient` (`client.provider_missing` without it), `createQueryHook` (key `apiQueryKey(id, input)`, abort signal passed) and `createMutationHook`, typed `UseQueryResult<Output, ApiError>` / `UseMutationResult<Output, ApiError, Input>`. Tests against a mocked server (`test/fixtures/mock-api.ts`, a recording fetch): `AC-F016-3 sends credentials and a fresh correlation id with every request`, `AC-F016-3 sends a given correlation id, and the workspace when the app has one`, `AC-F016-3 makes cor_ ULIDs from the clock and randomness`, `AC-F016-2 answers each operation's typed output`, `AC-F016-2 maps the API's error answer to a typed ApiError with its code and kind`, `AC-F016-2 keeps a retryable kind from the API`, `AC-F016-2 a request that gets no answer fails with client.network_failed`, `AC-F016-2 an answer not in the API's format fails with client.unexpected_response`, `AC-F016-2 an empty or 204 answer resolves with no body, and an abort is passed through` (`test/client.test.ts`); `AC-F016-2 a query hook shows loading, then its typed data`, `AC-F016-2 a query hook shows the error state with the API's code mapped to an ApiError`, `AC-F016-3 hook requests send credentials and a correlation id`, `AC-F016-2 a mutation hook shows pending, then its data`, `AC-F016-2 a mutation hook shows the error state with a typed ApiError` (`test/hooks.test.tsx`, jsdom). Browser (`e2e/client.e2e.ts`, the bundled client on one localhost port, a mocked API answering CORS like the Worker on another): `AC-F016-3 sends the session cookie the API set, with credentials, across origins`, `AC-F016-3 every request passes CORS with its correlation id and workspace`, `AC-F016-2 a request the browser blocks fails with client.network_failed`.
- Step 3 (AC-F016-1): the staleness test runs in `@ce/client`'s `pnpm test`, so `pnpm verify` fails while `src/generated/` differs from what `openapi.json` gives; `packages/client/turbo.json` adds `apps/api/openapi.json` to the test task's inputs so a cached pass cannot hide a stale client (checked with `turbo run test --dry=json`).
- Judgment calls (CR-031): `ApiError.code` is typed as the client's codes plus any string until the API publishes its error codes in openapi.json; success bodies are typed but not parsed at run time; no-input mutations are `mutate({})`; `ApiClient.call` is an arrow property so it can be passed around unbound.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables). 03 pass: no policy numbers (HTTP statuses and ULID lengths only). 04 pass: the API's error answers are parsed with zod (`zod/mini`); success bodies are typed from openapi.json, not parsed (CR-031). 05 pass: every failure is an `ApiError` with a code and kind (the generator, build-time only, throws plain errors when the document changes shape, as T-017's did); the one `catch` that does not rethrow turns a non-JSON body into `client.unexpected_response`. 06 pass (no logging). 07 pass: largest hand-written file 168 lines (`test/client.test.ts`); `src/generated/operations.ts` (507 lines) is generated and lint-ignored by the config; kebab-case. 08 pass. 09 pass: runtime `@tanstack/react-query`, `zod`, `@ce/core` (types), react as a peer, all in D-018; Prettier, esbuild, Playwright, jsdom and Testing Library are dev-only.
- CL-ARCH: 01 pass (`@ce/client` imports only types from `@ce/core`; `pnpm lint` boundaries). 02 pass: new and changed files are under `packages/client/**`, plus `pnpm-lock.yaml`, TASKS.md and CHANGE-REQUESTS.md (always editable). 03 pass: new operations reach the app by regenerating, no hand edits. 04 to 08 n/a (no providers, D1, events, mailboxes; the API is unchanged).
- CL-TEST: 01 pass (AC-F016-1..3 each have tests named with their id; F-016 complete). 02 pass: a mocked server and fixed ids, no network; the browser check uses local servers only. 03 n/a. 04 pass: 96.9% lines on `src` and `scripts` (generated files excluded), floor 80% in the test script. 05 pass (nothing skipped or weakened).
- CL-UI: 01 to 07 n/a (no components, screens or strings; the client takes no UI text). 08 pass: this is the `@ce/client` hook layer the app's data must come through; the `fetch` lint rule for app routes and components is unchanged.

### T-019 Static app shell

**Status:** done

Kind: frontend. Size: L. Features: F-015, F-009. Depends on: T-014, T-017, T-018. Completes: F-009.

Start from BuildBase's Vite admin-dashboard example, remove its demo pages, restyle with @ce/ui, and build to static files.

Steps:

1. Import admin-dashboard from the pinned commit in docs/SOURCES.md (MIT notice kept in THIRD_PARTY_NOTICES.md); delete the apps, chats and tasks demos, vercel.json and api/ (its auth handlers live in apps/api); remove axios, @radix-ui/react-icons and react-top-loading-bar; upgrade @buildbase/sdk to ~1.2.0.
2. Keep and restyle its data-table pieces, command menu, confirm dialog, import dialog, error pages (401, 403, 404, 500, maintenance), theme switch (driving data-theme) and skip-to-main link; components come from @ce/ui.
3. config.json loader, BuildBase provider, sign-in through the API, route guards, nav per design/screens/Main.dc.html.
4. Setup screen for first run; Settings opens BuildBase pre-built screens.
5. Workers static assets in SPA mode; Playwright: sign in, switch workspace, reload a deep link.

Creates: `apps/app/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- `pnpm verify` green on 2026-11-15: `@ce/app` 50 tests in jsdom (96.1% lines, 80% floor in its test script); `apps/api` 274 Workers tests (3 new, 6 updated, CR-032); everything else unchanged; budgets: API 241 KB gzip of 3072 KB, app initial JavaScript 202 KB gzip of 250 KB (the first app measured). `pnpm --filter @ce/app test:e2e` green: 13 checks in Chromium (Playwright 1.63.0, the preinstalled browsers) against the API Worker under `wrangler dev --env dev` with a fresh local D1, the built app under the App Worker's `wrangler dev`, and the fake BuildBase from `@ce/testing` (seeded demo people, wrapped in CORS by the test, CR-032); not part of `pnpm verify` (CR-030).
- Step 1: the app starts from the pinned admin-dashboard (`b851297`), MIT notice in `apps/app/THIRD_PARTY_NOTICES.md`. Its apps, chats and tasks demos, `vercel.json`, `api/` (now `apps/api`'s `/v1/auth/*`), axios, `@radix-ui/react-icons`, `react-top-loading-bar`, the mock auth store and the font, direction and layout providers are not carried over; `@buildbase/sdk` is `~1.2.0`. Runtime dependencies: `@buildbase/sdk`, `@ce/client`, `@ce/ui`, `@tanstack/react-query`, `@tanstack/react-router`, `react`, `react-dom`, `zod`.
- Step 2: kept and rebuilt on `@ce/ui` (components only from it, icons only from `@ce/ui/icons`): the command menu (`src/components/layout/command-menu.tsx`, Ctrl K or Cmd K), confirm dialog (`src/components/confirm-dialog.tsx`, used for sign-out), import dialog (`src/components/import-dialog.tsx`, FileDrop), error pages 401, 403, 404, 500 and maintenance (`src/components/errors/error-screens.tsx`, routes `src/routes/(errors)/`), the theme switch driving `data-theme` (`src/lib/theme.tsx`; user menu, command menu and Settings, light, dark or the device's), and the skip-to-main link. The data-table pieces are `@ce/ui`'s DataTable (T-017). Tests: `CL-UI-03 /401 ... /503 says what happened and what to do` (with axe), `ConfirmDialog offers the safe choice first and names the action`, `ImportDialog imports only once a file is chosen`, `the command palette opens with Ctrl K and goes to a section`, `the theme switch sets data-theme on the page` (`test/screens.test.tsx`, `test/app.test.tsx`).
- Step 3 (AC-F015-2, AC-F015-3, AC-F015-5): start-up reads the app's own `/config.json` (`src/lib/app-config.ts`, zod; served by the App Worker from its `API_BASE_URL` variable, `worker/`, and by the Vite dev server the same way), builds the @ce/client API client, then asks the API's `/config.json` through `useGetConfig` for BuildBase's `serverUrl`, `orgId` and `clientId` (`src/components/app/`). `config.not_configured` naming only BuildBase's ids, or `setup.required`, means first-run setup; anything else is a start-up error naming the missing variables and the reference. BuildBase's provider (`SaaSOSProvider`, lazily loaded with the SDK so the initial JavaScript stays in budget) gets the session id from `GET /v1/auth/session`, swaps the hosted page's code through `POST /v1/auth/verify` and signs out through `POST /v1/auth/signout` (`src/lib/session.ts`); the workspace loader picks the first workspace and the API client sends it as `X-Workspace-Id`. The route guard (`src/lib/guard.ts`, root `beforeLoad`) opens only setup and error pages before setup and sends a signed-out visitor to `/sign-in?redirect=<page>`; the page is kept in sessionStorage (same-app paths only) across BuildBase's hosted page. The shell follows design/screens/Main.dc.html: workspace switcher (BuildBase workspaces, create one), the seven sections from the navigation registry `src/config/nav.ts`, Settings and billing, the user menu; a drawer below 768px. Sections without a screen yet open a placeholder (`src/routes/$section.tsx`) that each feature's own route folder replaces. Tests: `AC-F015-2 reads /config.json at startup, then the API's, with no deployment values in the build`, `CL-UI-04 shows a loading state, then explains a deployment without its API address`, `CL-UI-04 says so when the API cannot be reached, and tries again`, `AC-F015-3 a signed-out visitor goes to sign in, and the page they asked for is kept`, `AC-F015-3 back from BuildBase, the person lands on the page they asked for`, `AC-F011-1 the provider swaps BuildBase's code through the API and keeps no session itself`, `AC-F015-5 the navigation matches the design: Inbox, Review, Companies, Campaigns, Personas, Mailboxes, Results` (compared with the labels parsed from Main.dc.html), `AC-F015-5 every navigation entry opens inside the shell; an unknown path is not found`, `switching workspace names the new workspace on the API's requests`, `creates a workspace from the switcher`, `signs out after confirming, through BuildBase and then the API` (`test/app.test.tsx`, the SDK stood in by `test/fixtures/sdk.ts`); `AC-F015-3 sends a signed-out visitor to sign in with the page they asked for`, `AC-F015-3 public pages need no session`, `AC-F015-3 keeps only paths on this app`, `AC-F011-2 reads the session once per page load, and a 401 means signed out` and the deployment and config tests (`test/lib.test.ts`, `test/config.test.ts`).
- Step 4 (AC-F009-1..4, AC-F015-4): `/setup` (`src/routes/setup/`): the setup token, BuildBase's details (`POST /v1/setup/buildbase`; fields BuildBase refused are marked by name, secrets never echoed; the sign-in address to register is shown), sign-in as the first admin, then for the instance admin the webhook signing secret (`PUT /v1/webhooks/buildbase/secret`, CR-027) and BuildBase's details again without the token. `/settings` opens BuildBase's pre-built screens: profile, security and passkeys, devices, notification preferences, workspace, members and roles, plan and billing, usage; instance admins also get a link to setup. BuildBase's screens take the design system's colours from @ce/ui's token values (`src/lib/buildbase-theme.ts`). Tests: `AC-F009-1 before setup, every page sends people to the setup page`, `AC-F009-1 an API that still waits for setup sends a signed-in visit to the setup page`, `AC-F015-4 account, security, members, plan and notification preferences open BuildBase's pre-built screens`, `AC-F009-4 only an instance admin sees the way back to setup` (`test/app.test.tsx`); `AC-F009-2 tests BuildBase's details with the API before saving, and marks only refused fields`, `AC-F009-3 a wrong token, or one that stopped working, says what happened`, `AC-F009-4 an instance admin reruns setup without the token and saves the webhook secret`, `AC-F009-4 someone signed in who is not an instance admin cannot change setup` (`test/setup-screen.test.tsx`); `AC-F009-1 before setup opens only setup and the error pages` (`test/lib.test.ts`). F-009 is complete: the API side was tested by T-013, the screen here.
- Step 5 (AC-F015-1): `vite build` writes only static files to `dist/`; `wrangler.jsonc` serves them as Workers static assets with `not_found_handling: "single-page-application"`, running `worker/index.ts` first only for `/config.json`. `pnpm dev` (root) now starts the app with the API and the fakes (CR-004). Tests: `AC-F015-1 runs only for /config.json; every other path is a static file or the SPA fallback`, `AC-F015-1 wrangler.jsonc serves dist/ as static assets in single-page-app mode`, `AC-F015-2 answers /config.json with the API's address ...`, `AC-F015-2 answers 503 naming API_BASE_URL, never its value ...`, `AC-F015-2 no deployment value is written into the app's code or build config` (`test/config.test.ts`), `AC-F001-1 the root pnpm dev runs the app's dev server with the API and the fakes` (`test/dev.test.ts`). Chromium (`e2e/app.e2e.ts`): `AC-F015-1 pnpm --filter app build produces only static files`, `AC-F015-2 no deployment value is baked into the build`, `AC-F009-1 before setup, every page opens the setup page`, `AC-F009-2 AC-F009-3 token, BuildBase details tested before saving, then the first person to sign in becomes instance admin` (a refused org token is marked, the real one saved, the person signs in through the fake's hosted page and comes back as instance admin, saves the webhook secret, and SETUP_TOKEN then answers 403 `setup.token_retired`), `AC-F011-1 AC-F015-3 a signed-out visitor signs in through BuildBase and lands on the deep link` (the F-011 Playwright sign-in flow: `__Host-ce_session` HttpOnly, Secure, SameSite=Lax, unreadable from script), `AC-F015-1 a deep link reloads through the SPA fallback, inside the shell`, `AC-F015-5 switching workspace names the new workspace on API requests`, `AC-F015-4 settings open BuildBase's pre-built screens` (the SDK's own dialog), `signs out through BuildBase and the API`, and four `CL-UI-05 CL-UI-06 ...` checks.
- Changes outside `apps/app/**` (CR-032): the API keeps CORS for the app origins before first-run setup (without it the setup page could not reach the API on a real deployment) and serves `buildbase.serverUrl` in `/config.json`, with tests; `openapi.json` and `packages/client/src/generated/` regenerated (always editable); the root `lint` script runs ESLint with a 4 GB heap, which the whole repository now needs. CR-004, CR-027 and CR-030 statuses updated. New App Worker variable `API_BASE_URL` (name only; T-072 lists it in docs/staging.md). No Cloudflare resource was created or changed; `CLF_ADMIN_TOKEN` was not used.
- CL-CODE: 01 pass (`pnpm typecheck`; no `any`, no non-null assertions). 02 pass (`pnpm lint`, no disables; TanStack's `redirect`/`notFound` are thrown with `throw: true`). 03 pass: no policy numbers (HTTP statuses and colour-conversion arithmetic only; React Query retries a retryable failure once). 04 pass: the app's `/config.json` and route search params by zod, the API's error answers by @ce/client's zod envelope; API success bodies are typed, not parsed (CR-031); the App Worker checks `API_BASE_URL` as an http(s) origin. 05 pass: every failure is an ApiError with a code (the app may not use @ce/core's AppError at run time); catches that do not rethrow: a failed workspace creation shown on the field, and private-browsing storage. 06 pass (no logging). 07 pass (largest hand-written file 288 lines, `test/app.test.tsx`; CSS split under 300; kebab-case and TanStack route marks; `route-tree.gen.ts` generated in Prettier's style). 08 pass. 09 pass: runtime dependencies all in D-018; Vite, the router plugin, Tailwind's Vite plugin, Wrangler, Playwright, jsdom, Testing Library, axe-core and `@hono/node-server` are dev-only.
- CL-ARCH: 01 pass (`pnpm lint` boundaries: `@ce/ui`, `@ce/client`, `@buildbase/sdk/react`; `@ce/testing` only in tests). 02 pass with CR-032: new files under `apps/app/**`; the API, root `package.json` and generated files as listed there; TASKS.md and CHANGE-REQUESTS.md always editable. 03 pass: routes are files under `src/routes/` (their `components/` and `queries.ts` ignored by the generator), navigation is the `src/config/nav.ts` registry, sections without screens use the placeholder route rather than files in other features' folders. 04 pass (BuildBase reached only through the SDK in the browser and the API's facade). 05 to 07 n/a (no D1, events or mailboxes in the app). 08 pass: the API only grew (`buildbase.serverUrl` added; CORS allows more, never less; openapi diff is one added field).
- CL-TEST: 01 pass (AC-F009-1..4 and AC-F015-1..5 each have tests named with their id; F-009 complete; F-015 completes with T-072). 02 pass: jsdom tests use a scripted network and a stand-in SDK; the browser checks use `@ce/testing`'s fake BuildBase, local D1 and random SETUP_TOKEN and MASTER_KEY per run, nothing outside localhost. 03 n/a. 04 pass: 96.1% lines on `apps/app/src` and `worker` (route tree, entry and dev gallery excluded), floor 80% in the test script. 05 pass (nothing skipped or weakened; the API tests that pin `/config.json`'s shape gained the new field).
- CL-UI: 01 pass (`pnpm lint` design-token rule; layout in `src/styles/*.css` from tokens only, breakpoints are bp-tablet and bp-desktop written out). 02 pass (no Letter typography or marker in the shell). 03 pass: sentence case, buttons name their action ("Test and save", "Continue to sign in", "Save secret"), problems say what happened and how to fix it (start-up errors name the variable; setup shows the API's explanation and the reference); one primary action per view on setup. 04 pass: start-up loading and error states, setup and settings skeletons, empty placeholder for unbuilt sections (tested). 05 pass: axe (colour contrast included) clean in Chromium on the shell, settings and setup in both themes at 375 and 1280px, and in jsdom on every error page, sign-in and setup; skip link, landmarks, labelled controls, 44px targets from @ce/ui. 06 pass: no sideways scroll at 375 and 1280px in light and dark (e2e; screenshots with `E2E_SCREENSHOTS`), drawer navigation at 375px. 07 pass (`pnpm lint` no-literal-ui-strings; every string in `src/messages/en.json`). 08 pass: API data only through @ce/client (`useGetConfig`, `useReadSession`, the setup and webhook hooks, `client.call` for the provider's callbacks); `fetch` only in `src/lib/app-config.ts` for the app's own `/config.json`.
- CL-PERF: 01 pass (`pnpm budget`: app initial JavaScript 202 KB gzip of 250, BuildBase's SDK loads lazily; API 241 KB of 3072). 02 n/a (no inbox yet). 03 n/a (no lists).

### T-077 Self-onboarding with minimal configuration

**Status:** done

Kind: feature. Size: M. Features: F-007, F-009. Depends on: T-019.

Apply decision D-024: one required secret (`MASTER_KEY`), everything else derived or entered in the setup flow, and a local `pnpm dev` that a person can sign in to and set up end to end.

Steps:

1. API: derive its base URL from the request; read app origins from instance settings with a default derived from the request's site; keep the current variables only as optional overrides. `/config.json` and CORS work on a fresh deployment with no variables set.
2. First-run claim: replace the person-set `SETUP_TOKEN` with a one-time setup code generated at first boot (hash stored, code shown in Worker logs), keeping `SETUP_TOKEN` as an optional override. The setup screen explains where to find the code.
3. App Worker: find the API without a variable (same-origin path, or the sibling Worker on the same workers.dev subdomain or domain), with `API_BASE_URL` as an optional override.
4. Setup screen: a guided checklist (vault ready, BuildBase details, first admin, webhook secret, app origins) that shows what is done and what is left, and explains how to fix a missing `MASTER_KEY`.
5. `pnpm dev`: the fake BuildBase answers CORS, the API runs with its dev environment, and a person can sign in and finish setup in a browser.
6. docs/configuration.md: the full list of variables, which are required (only `MASTER_KEY`) and which are optional overrides; a script `scripts/screenshots.mjs` that captures every app screen in both themes at 375 and 1280 px into `docs/screenshots/`.

Creates: `docs/configuration.md`, `scripts/screenshots.mjs`, `docs/screenshots/**`, new files under `apps/api/src/**` and `apps/app/src/**`

May edit: `apps/api/src/config/**`, `apps/api/src/http/**`, `apps/api/src/platform/setup/**`, `apps/api/wrangler.jsonc`, `apps/app/**`, `packages/testing/**`, `package.json`, `README.md`

Checklists: CL-CODE, CL-SEC, CL-TEST, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested
- [x] documented

Evidence:

- 2026-11-15: `pnpm verify` green (format, lint, typecheck, unit tests, 293 Workers tests, budgets: API 245 KB of 3072 KB, app initial JS 203 KB of 250 KB); `pnpm --filter @ce/app test:e2e` 14 passed; `pnpm --filter @ce/ui test:e2e` 16 passed.
- Required vs optional (docs/configuration.md): required is only the API Worker's `MASTER_KEY` secret. Optional overrides: `SETUP_TOKEN`, `API_BASE_URL`, `APP_ORIGINS`, `BUILDBASE_ORG_ID`, `BUILDBASE_CLIENT_ID` on the API, and `API_BASE_URL` on the App Worker.
- Step 1: the API's base URL is the request's origin and the app origins come from setup's `app_origins` section, else a default of any https origin on the API's registrable domain (`apps/api/src/config/app-origins.ts`); `registrableDomain` treats generic second levels under two-letter country domains as public so the default is never a public suffix. Tests: `AC-F007-3 D-024 without API_BASE_URL the API's base URL is the origin the request reached`, `AC-F007-4 D-024 app origins: APP_ORIGINS overrides setup's saved list, which overrides the derived default`, `AC-F007-4 D-024 the derived default allows only https origins on the API's own registrable domain`, `AC-F007-4 D-024 never widens a site to a public second level under a country domain` (config.test.ts); `AC-F007-4 D-024 with no variables set, only https origins on the API's own domain may call it` (cors.test.ts); `AC-F007-3 D-024 GET /config.json needs no API_BASE_URL or APP_ORIGINS` (platform.test.ts); `AC-F007-3 D-024 after setup, /config.json and CORS work with no variable set`, `AC-F007-4 D-024 with no variables the app's own domain may call; saved origins replace that default`, `AC-F007-4 D-024 refuses origins off the API's domain, and a list that would lock this page out` (self-onboarding.test.ts). New route `PUT /v1/setup/app-origins`.
- Step 2: a one-time setup code (20 Crockford base32 characters, 100 bits, SETUP_CODE_CHARACTERS) is issued by the first `GET /v1/setup/status` (new public route), stored only as a SHA-256 hash (`setup_code` section, hash kept out of the audit log), written once to the Worker's logs and never answered; SETUP_TOKEN overrides it. Security: claiming the first admin also needs the code, through a `__Host-ce_setup` HttpOnly cookie left by the code check and read at sign-in, or by entering the code while signed in, so a stranger who signs in first on a fresh public deployment gets nothing. Tests: `platform/setup/setup-code.test.ts` (7, `AC-F009-3 D-024 ...` and `AC-F008-4 D-024 the public status says whether MASTER_KEY is usable ...`), `AC-F009-3 D-024 without SETUP_TOKEN, the code the API wrote to its logs opens setup`, `AC-F009-3 D-024 a person who signed in without the code becomes admin by entering it while signed in` (self-onboarding.test.ts), `AC-F009-3 D-024 signing in first without the code, or with a wrong one, makes nobody admin` (platform setup.test.ts), `AC-F009-3 D-024 signing in first is not enough: without the setup claim nobody becomes instance admin` (auth.test.ts), e2e `AC-F009-3 D-024 a stranger who signs in first does not get the instance; only the setup code opens it`.
- Step 3: the App Worker finds the sibling `…api…` Worker from its own host, `API_BASE_URL` an optional override: `AC-F015-2 D-024 without API_BASE_URL finds the sibling API Worker on the same subdomain or domain` (apps/app/test/config.test.ts).
- Step 4: the setup screen is a six-step checklist (setup code, vault key, BuildBase, app address, first admin, webhook secret) with a MASTER_KEY notice saying where and how to set it: `apps/app/test/setup-checklist.test.tsx` (5 tests, `AC-F009-3 D-024 a checklist shows what is done and what is left, and where the setup code is`, `AC-F008-4 D-024 a missing MASTER_KEY is explained ...`, `... the SETUP_TOKEN override ...`, `AC-F007-4 D-024 the app's address can be narrowed ...`, `... signed in without the code becomes admin by entering it`); e2e `AC-F009-2 AC-F009-3 setup code from the logs, BuildBase details tested before saving, then the first person to sign in becomes instance admin` reads the code from the API's own output.
- Step 5: root `pnpm dev` applies local migrations, then runs turbo with CLOUDFLARE_ENV=dev, so the API runs its `dev` environment (only a fake, public MASTER_KEY var); the fake BuildBase answers CORS (`serveFakes`, `withCors`) and the SDK's `device-token`, `users/attributes`, `users/features`, and prints the fake BuildBase details. Checked by hand: Chromium against `pnpm dev` entered the logged code, saved BuildBase, signed in as admin, saved the webhook secret and landed on /inbox. Tests: `AC-F001-1 D-024 pnpm dev migrates a local database ...` (apps/app/test/dev.test.ts), `AC-F001-1 T-077 the fake BuildBase answers browsers across origins ...`, `AC-F001-1 T-077 answers what the React SDK reads as a session loads ...` (packages/testing).
- Step 6: docs/configuration.md, README; `pnpm screenshots` (scripts/screenshots.mjs starts apps/app/e2e/screenshots.ts, reusing the e2e stack, since nothing may import from apps/*) saved 88 PNGs at device scale 1 (4.7 MB), light and dark at 375 and 1280 px: docs/screenshots/setup/ (code, buildbase, claim, complete), sign-in/, inbox/, review/, companies/, campaigns/, personas/, mailboxes/, results/, settings/ (page and BuildBase profile dialog), navigation/ (menu), errors/ (401, 403, 404, 500, 503), start-error/ (not-configured, unreachable). The dev-only `/dev/gallery` is not in a production build; @ce/ui's own visual snapshots cover it.
- CL-CODE: 01 pass (typecheck). 02 pass (lint, no disables). 03 pass: new numbers are constants `SETUP_CODE_CHARACTERS`, `SETUP_CLAIM_COOKIE_SECONDS`, `APP_ORIGINS_MAX` in CONSTANTS.md and @ce/core/constants. 04 pass: new bodies and the stored sections are zod schemas. 05 pass: new errors `setup.app_origins_invalid`, `setup.app_origins_exclude_caller`; only AppError is caught when testing a claim proof. 06 pass: core logger only; the one deliberate exception is the setup code's single info line, which D-024 asks for; no other secret is logged (tests check SETUP_TOKEN and BuildBase secrets stay out of logs). 07 pass (files under 300 lines, kebab-case). 08 pass. 09 pass: no new runtime dependency.
- CL-SEC: 01 pass: new routes are `public` like the other setup routes and check the code or an instance admin in the handler; the registry test passes. 02 pass: no real secret anywhere; the dev environment's MASTER_KEY is a documented public fake for local use only; the setup code is stored as a hash and kept out of the audit log. 03 n/a (no new webhook). 04 n/a. 05 n/a. 06 pass: no new outside calls.
- CL-TEST: 01 pass (AC ids above). 02 pass: fake BuildBase and local D1/KV only. 03 n/a. 04 pass (app coverage threshold 80% met in `pnpm test`). 05 pass: no skipped tests; T-008/T-013/T-014 tests whose behaviour D-024 changed (variables required, first sign-in claims admin) were rewritten to the new rule with equal or stronger checks and the old cases kept as overrides.
- CL-UI: 01 pass (lint). 02 n/a. 03 pass: sentence case; problems say what to fix (MASTER_KEY notice, wrong code, lockout). 04 pass: the setup page shows a skeleton while loading and each failure as a notice. 05 pass: axe in `CL-UI-05 the setup page has no axe violations` and the e2e at 375/1280 in both themes. 06 pass: e2e and the screenshots above. 07 pass (lint). 08 pass: data only through @ce/client hooks (`useGetSetupStatus`, `useSaveSetupAppOrigins`).
- Change requests: CR-034 raised (constants table edited outside the lists; docs/permissions.md and a cron-issued code left to other tasks; security judgment calls to confirm). Notes added to CR-004, CR-017, CR-025, CR-032. CR-011's lint rule untouched.

### T-071 Demo seed data

**Status:** done

Kind: test. Size: S. Features: F-015. Depends on: T-019.

Seed a workspace with the running example (InvoiceBot offer, agency persona, companies, contacts, threads) for local development and screenshots.

Steps:

1. Seed builders in @ce/testing using the scoped repository.
2. `pnpm seed:demo` for local D1; refuses to run against a remote database.

Creates: `packages/testing/src/seed/demo/**`, `scripts/seed-demo.mjs`

May edit: `packages/testing/src/index.ts`, `package.json`

Checklists: CL-CODE, CL-TEST.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-15: `pnpm verify` green (format, lint, typecheck, unit tests: @ce/testing 51 including 20 new; Workers tests: apps/api 293 and @ce/testing's new script test 3; budgets API 245 KB of 3072 KB, app initial JS 203 KB of 250 KB). No screen changed, so no screenshots; no Cloudflare resource touched, `CLF_ADMIN_TOKEN` not used, no new environment variable (D-024).
- Step 1: `packages/testing/src/seed/demo/` (import `@ce/testing/seed/demo`). `buildDemoData()` builds the running example from design/screens with deterministic ids (registered prefixes `ofr_`, `prs_`, `co_`, `ct_`, `thr_`, `msg_`): the InvoiceBot offer, the "Agency finance lead" persona (version 3, titles, companies, buying signals and skip rules, each with its reason), 7 companies with saved evidence quotes (Copperleaf Digital, Northwind Studio, Lumen Works, ...), 10 contacts, and 5 threads (first email and reply) covering interested, question, referral, not_now and out_of_office; every prospect address and page is on a reserved `.example` domain, and the mail is signed by the workspace owner. `seedDemoDatabase(db)` writes through the scoped repository only, every writer's rows and events in one D1 batch: `workspaceWriter` provisions the fake BuildBase's founder workspace (`demoTarget()`, the one `pnpm dev` serves) exactly as T-015's webhook does (directory entry, workspace record, audit entry, `workspace.provisioned` in the outbox) unless it is already provisioned, and refuses an archived one; `ownershipWriter` records the offer and persona as shared resources owned by the founder (T-016). A second run changes nothing. The other parts of the example have no tables yet; each later task adds a writer to `DEMO_WRITERS` (CR-035). Tests: `build.test.ts` (7, `T-071 holds the running example ...`, `... same data, ids included, on every run`, `... reserved .example domain ...`), `seed.test.ts` (7, against in-memory SQLite with the committed migrations: `T-071 provisions the demo workspace as BuildBase's webhook would ...`, `... records the offer and persona as shared ...`, `... seeding again changes nothing ...`, `... a workspace BuildBase already provisioned is seeded in place`, `... leaves an archived demo workspace alone`, `... writes all or nothing ...`, `T-071 is the founder workspace the fake BuildBase of pnpm dev serves`).
- Step 2: `pnpm seed:demo` (`scripts/seed-demo.mjs`) applies pending migrations locally (`wrangler d1 migrations apply DB --local --env dev`), opens the API's `dev` environment with Wrangler's `getPlatformProxy` (`remoteBindings: false`; that environment's database has a placeholder id, so it cannot name staging) and runs the seed; it refuses `--remote`, `--preview`, `--env`, `--config` and any unknown flag before touching anything, and takes `--persist-to <dir>` like Wrangler. Tests: `args.test.ts` (9, `T-071 refuses to run against a remote database: ...`), `seed-demo-script.test.ts` (3, real Wrangler local D1 in a temporary folder: `T-071 refuses to run against a remote database, before touching anything`, `T-071 migrates and seeds a local D1 through the scoped repository, and a second run changes nothing`). Checked by hand: `pnpm seed:demo` twice against `pnpm dev`'s own local database (provisioned, then "already provisioned").
- Judgment calls (CR-035): @ce/testing depends on @ce/core and @ce/db and runs the script test under `test:workers`; the root gained dev-only `@ce/db`, `@ce/testing` and `wrangler`; the demo is not exported from `@ce/testing`'s root entry (it would make every consumer type-check D1 types); prospect domains are `.example` rather than the design's lookalike real domains; the sender is the fake founder (Fran), not the design's "Sam Patel".
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: no policy numbers (fit scores, confidences and dates are example data). 04 pass: the stored directory entry and workspace record are read back with zod; the command line is parsed and refused with reasons. 05 pass: failures are AppError (`validation.invalid_input`, `resource.conflict` for an archived workspace, `internal.unexpected` for a broken example); the script reports them and exits 1. 06 pass: no logger use or console; the script writes plain status lines to stdout and contains no secret. 07 pass (largest file 196 lines, `companies.ts`; kebab-case). 08 pass. 09 pass: no runtime dependency added to shipped code; wrangler and the workspace packages are dev-only.
- CL-TEST: 01 n/a (the task completes no criterion; tests are named `T-071 ...`). 02 pass: in-memory SQLite and Wrangler's local D1 only, fixed clock and deterministic ids, nothing remote. 03 n/a. 04 pass (seed folder fully exercised by its tests). 05 pass: nothing skipped or weakened; moving the slow script test to `test:workers` keeps the other packages' existing timeouts as they are.

### T-072 Staging on Cloudflare

**Status:** done

Kind: setup. Size: M. Features: F-007, F-015. Depends on: T-019, T-013. Completes: F-007, F-015.

Connect both Workers to the repository with Cloudflare Workers Builds so the staging branch deploys to workers.dev; a person sets the variables and secrets in the Cloudflare dashboard.

Steps:

1. Wrangler environments for the app and API on workers.dev, bound to the resources in docs/infrastructure.md (T-076); build and deploy commands added to docs/deploy.md.
2. The API's deploy command applies pending D1 migrations before the new version takes traffic.
3. GET /health reports whether first-run setup is complete, so the person knows when to open the setup page.
4. docs/staging.md lists every variable and secret the person sets in Cloudflare, by name only, never values.

Creates: `docs/staging.md`

May edit: `docs/deploy.md`, `apps/api/wrangler.jsonc`, `apps/app/wrangler.jsonc`

Checklists: CL-CODE, CL-ARCH.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] documented

Evidence:

- 2026-11-15: `pnpm verify` green (format, lint, typecheck, unit tests: @ce/config 225 with 7 new, @ce/app 57, @ce/ui 54, @ce/testing 51, @ce/db 33, @ce/core 61, @ce/client 26; Workers tests: apps/api 296 with 3 new, @ce/db 11, @ce/testing 3; budgets API 245 KB of 3072 KB, app initial JS 203 KB of 250 KB). One earlier run timed out in `@ce/db`'s 5 s ESLint test under parallel load; the rerun passed unchanged.
- Step 1: both `wrangler.jsonc` top levels are the deployed Workers on workers.dev, `coldmailer-api` bound to every T-076 resource and `coldmailer-app` serving `dist/`; the names follow the App Worker's sibling rule (D-024), so neither needs a variable. Build and deploy commands, what each deploy runs, and the dashboard steps to connect the repository are in docs/deploy.md. Tests (`packages/config/test/staging.test.js`): `T-072 the deployed API Worker is bound to every resource in docs/infrastructure.md`, `T-072 both deploys name the top-level Worker, never the local dev environment`, `AC-F015-2 the deployed App Worker finds the deployed API Worker by its name (D-024)`.
- Step 2: the API's `pnpm run deploy` is `wrangler d1 migrations apply DB --remote --env="" && wrangler deploy --env=""` (CR-018, CR-036), so a failed migration stops the deploy. Test: `T-072 the API's deploy applies pending D1 migrations to the deployed database, then deploys`.
- Step 3: `GET /health` answers `{ status: "ok", setup: { status, adminClaimed }, vault: { status: "ok" } | { status: "error", code, message } }`, `Cache-Control: no-store`, never issuing the setup code (CR-023, CR-036); `openapi.json` and `packages/client/src/generated/` regenerated. Tests (`apps/api/src/http/routes/platform/health.test.ts`): `T-072 reports first-run setup as required until BuildBase details are saved, then complete`, `T-072 AC-F008-4 reports a missing or malformed MASTER_KEY by code, still answering 200`, `T-072 never answers a secret and never issues the setup code`; T-008's `GET /health answers ok without any configuration` unchanged.
- Step 4: docs/staging.md: the two Workers and their addresses, `MASTER_KEY` as the only required secret (format and where to set it), every optional override by name (`SETUP_TOKEN`, `API_BASE_URL`, `APP_ORIGINS`, `BUILDBASE_ORG_ID`, `BUILDBASE_CLIENT_ID` on the API, `API_BASE_URL` on the app), first-run steps, where the setup code is, and how to deploy by hand. docs/infrastructure.md gains the Analytics Engine dataset. Tests: `T-072 names MASTER_KEY as the only required secret (D-024)`, `T-072 lists every variable and secret the Workers read, the rest as optional overrides`, `T-072 holds names only, never a value that looks like a key or token`.
- Deployed 2026-11-15 with `CLF_ADMIN_TOKEN` passed as `CLOUDFLARE_API_TOKEN` to each Wrangler command only (never printed or stored), after `pnpm verify`: the account had no Workers before. `pnpm --filter @ce/api run deploy` applied `0001_base.sql` and `0002_ownership.sql` to `coldmailer-staging`, then deployed `coldmailer-api` (version `e735da7b-992d-4597-b99d-ca227a133166`, the cron, seven producers and eight consumers); `pnpm --filter @ce/app build` and `run deploy` deployed `coldmailer-app` (version `9be43885-d3e2-47a0-b8ce-3e91c48db1af`, 85 static files). No variable or secret was set; no other resource was created or changed.
- HTTPS checks: API `GET /health` 200 `{"status":"ok","setup":{"status":"required","adminClaimed":false},"vault":{"status":"error","code":"vault.master_key_missing",...}}`; `GET /config.json` 503 `config.not_configured` naming `BUILDBASE_ORG_ID` and `BUILDBASE_CLIENT_ID` (the expected answer before setup, which the app reads as "open setup"); `GET /openapi.json` 200; `GET /v1/setup/status` 200 `{"status":"required","adminClaimed":false,"access":"setup_code","vaultReady":false}` (twice, same answer); a CORS preflight from the app's origin 204 with that origin and credentials allowed. App `GET /` 200 HTML, `GET /config.json` 200 `{"apiBaseUrl":"https://coldmailer-api.zorli.workers.dev"}` (no variable set), `GET /setup` 200 (SPA fallback).
- Setup code: `wrangler tail coldmailer-api` (its output redacted by a filter before reaching the terminal or disk) showed one info line, "first-run setup code issued: enter it on the app's setup page", with a `setupCode` field, at 2026-11-15T18:35:01Z on the first `GET /v1/setup/status`; later calls issued none. The code itself was never displayed or written anywhere; a person finds it in the API Worker's logs (docs/staging.md).
- Headless Chromium (Playwright 1.63.0) on the deployed app: `/inbox` lands on `/setup`, which calls the API (`/config.json` 503, `/v1/setup/status` 200) and shows the six-step checklist with "Vault key (MASTER_KEY): Fix it in the Cloudflare dashboard" and the MASTER_KEY notice, then the setup-code form; no page errors, axe found no violations, no sideways scroll, `data-theme` as chosen. Screenshots: `docs/screenshots/staging/setup-375-light.png`, `setup-375-dark.png`, `setup-1280-light.png`, `setup-1280-dark.png`. Not driven further: the code step needs the logged code, and saving BuildBase needs MASTER_KEY, which a person sets.
- Left for a person (CR-036): set `MASTER_KEY` on `coldmailer-api`; connect both Workers to the repository in Workers Builds with the settings in docs/deploy.md, turn off non-production branch builds, and add D1 Edit and Queues Edit to the build token. Until then staging updates only by hand (`pnpm run deploy`), so G0's "deployed through Cloudflare from the latest commit" needs that connection.
- F-007 and F-015 are complete: every criterion has tests named with its id (AC-F007-1..4 from T-008, T-019, T-077; AC-F015-1..5 from T-019, T-077, plus the naming test here), and both Workers now run on staging.
- Change requests: CR-036 raised (files outside the lists, `/health` judgment calls, dashboard steps); notes on CR-017, CR-018, CR-023, CR-025, CR-032, CR-034. CR-011's lint rule untouched.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers; HTTP status codes only). 04 pass: `/health` takes no input; MASTER_KEY is read through `setupSecretsOf` (zod) and the stored state through the setup store's schema; the response has a zod schema. 05 pass: vault problems come back from `checkVaultHealth` as data; other failures reach the error middleware; nothing swallowed. 06 pass: no logging added; `/health` carries no secret (tested). 07 pass (health.ts 97 lines, tests under 150; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-036: created `docs/staging.md`; edited `docs/deploy.md` and both `wrangler.jsonc` (May edit), always-editable `openapi.json`, `packages/client/src/generated/**`, `docs/screenshots/**`, TASKS.md and CHANGE-REQUESTS.md; the rest is listed in CR-036. 03 pass: `/health` stays the platform route in the route registry. 04 pass (no outside calls). 05 pass: reads go through the setup store and the vault keyring (`db.forInstance()`). 06 n/a (no state change). 07 n/a. 08 pass: `/health` only gains optional fields; no endpoint removed or renamed.

### T-020 Gate G0: foundation

**Status:** done

Approved by the owner on 2026-11-15.

Kind: gate. Size: S. Features: F-001, F-002, F-003, F-004, F-005, F-006, F-007, F-008, F-009, F-010, F-011, F-012, F-013, F-014, F-015, F-016. Depends on: T-019, T-016, T-010, T-071, T-072.

Demo the foundation and stop for human approval.

Steps:

1. Run CL-GATE.
2. Staging must be deployed through Cloudflare from the latest commit before this demo.
3. Write docs/gates/G0.md: on the staging URL, sign in with real BuildBase, create and switch workspace, see the app shell, find workspace.provisioned in the event explorer, replay a dead letter.

Creates: `docs/gates/G0.md`

May edit: only always-editable files

Checklists: CL-GATE.

Done when:

- [x] checklist passed
- [x] documented
- [x] human approved

Evidence:

- 2026-11-15: gate walked; `docs/gates/G0.md` written (what was built, demo steps on staging, CL-GATE results, open change requests split into owner decisions before P1 and non-blocking, dashboard and console actions, risks). Set to `in review`; "checklist passed" is left unticked because CL-GATE-02 and CL-GATE-03 are not fully met (below), and "human approved" is for a person.
- Dependencies: T-019, T-016, T-010, T-071 and T-072 are `done`, as is every other P0 task.
- CL-GATE: 01 pass with notes (all 23 P0 tasks `done`; no change request has a blocking status; owner decisions before P1 listed in G0.md). 02 partly met: `TURBO_FORCE=true pnpm verify` green on this branch with no cache (format, lint, typecheck; unit tests @ce/config 225, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 51, @ce/app 57; Workers tests @ce/api 296, @ce/db 11, @ce/testing 3; budgets API 245 of 3072 KB, app initial JS 203 of 250 KB), and `pnpm --filter @ce/app test:e2e` 14 passed, `@ce/ui test:e2e` 16 passed, `@ce/client test:e2e` 3 passed; not met: no Cloudflare build exists and remote `main` holds only T-001's scaffold (CR-037), e2e is in no build (CR-030). 03 not run: the demo needs MASTER_KEY and real BuildBase details, which a person sets. 04 written for review (G0.md, "Demo on staging"). 05 pass: every P0 task naming CL-SEC or CL-UI has its results in evidence, none failed.
- Staging over HTTPS (2026-11-15): API `GET /health` 200 (setup `required`, `adminClaimed` false, vault `vault.master_key_missing`); `GET /config.json` 503 `config.not_configured` (expected before setup); `GET /v1/setup/status` 200 (`access: setup_code`, `vaultReady: false`); `GET /openapi.json` 200 and identical to `apps/api/openapi.json`; CORS preflight from the app origin 204 with credentials. App `GET /config.json` 200 naming the API, `/` and `/setup` 200. Headless Chromium (Playwright 1.63.0): `/` (1280 px), `/setup` (375 px) and `/inbox` (1280 px) land on `/setup` showing the six-step checklist and the MASTER_KEY step, no page errors, no sideways scroll, requests only to the two Workers. Read-only `wrangler deployments list`: one manual ("Upload") deployment per Worker, T-072's versions; Workers Builds not connected (step 2 not met, CR-037).
- Demo (step 3) not run: blocked on a person setting MASTER_KEY, configuring BuildBase and answering CR-009; dead-letter replay has no natural trigger on P0 staging and is covered by Workers tests (CR-037). No Cloudflare resource changed, nothing deployed, no secret or setup code read or written.
- Change requests: CR-037 raised (main behind, replay demo, API-only explorer).
- 2026-11-15, approval: the owner approved G0 with the known gaps. CL-GATE-02 (deploy through Workers Builds from the latest commit) and CL-GATE-03 (demo on staging with real BuildBase) are waived by the owner for G0, per CR-037: the owner will bring `main` up to date and connect Workers Builds, and the real-BuildBase demo runs once `MASTER_KEY` is set and CR-009 is answered. The owner also accepted the recommendations in docs/gates/G0.md for the open change requests.

## P1 Send and receive (weeks 3-6), gate T-042

### T-078 Provisioning backfill

**Status:** done

Kind: backend. Size: S. Features: F-012. Depends on: T-020.

Provision the BuildBase workspaces created before the webhook signing secret was saved, which no webhook will ever provision (CR-027).

Steps:

1. Facade read of the organisation's workspaces with the service session (the service-session route is still CR-009's question; test against the fake BuildBase).
2. `provisionMissingWorkspaces` in `apps/api/src/platform/provisioning/`: provisions each listed workspace that is not in the directory exactly as a verified `workspace.created` does (same records, one `workspace.provisioned` each, exactly once even when a webhook arrives at the same time), and leaves provisioned and archived workspaces unchanged.
3. `POST /v1/provisioning/backfill` (`instance_settings.update`, recent sign-in) runs it and answers how many workspaces were provisioned and skipped; saving the signing secret with `PUT /v1/webhooks/buildbase/secret` runs it once too.
4. docs/permissions.md lists the route under `instance_settings.update`.

Creates: `apps/api/src/platform/provisioning/backfill/**`, `apps/api/src/platform/buildbase/workspace-list.ts`, `apps/api/src/http/routes/provisioning/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/platform/buildbase/index.ts`, `apps/api/src/platform/provisioning/index.ts`, `apps/api/src/http/routes/webhooks/buildbase/secret.ts`, `apps/api/src/http/openapi/openapi.test.ts`, `docs/permissions.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-15: built against the fake BuildBase. The service session is still CR-009's assumed route (`POST /api/v1/auth/service-session`); the workspace list is the SDK's `getWorkspaces()` route, `GET /api/v1/public/workspaces` with `x-session-id`, which the fake answers with every workspace for a service session. On real BuildBase, until CR-009 is answered, the backfill answers 503 `dependency.unavailable` and provisions nothing.
- Step 1: `apps/api/src/platform/buildbase/workspace-list.ts` `listWorkspaces(server, serviceSession, fetch)` (zod-parsed bare list or `{ data }` envelope, ids only; a 401 forgets the cached service session; no answer, a refusal, a 5xx or an unreadable answer is `dependency.unavailable` with `check: "workspace_list"`) and `listOrgWorkspaces(env, logger)` through the facade's `server()` and `serviceSession()`, exported from the facade's `index.ts`. Tests (`apps/api/src/platform/provisioning/backfill/workspace-list.test.ts`): `T-078 lists every workspace of the organisation with the service session`, `T-078 reads the bare list and BuildBase's { data } envelope`, `T-078 a 401 forgets the cached service session and answers dependency.unavailable`, `T-078 no answer, a 5xx or an answer it cannot read is dependency.unavailable`.
- Step 2: `apps/api/src/platform/provisioning/backfill/` `provisionMissingWorkspaces({ runtime, logger, correlationId, workspaces })` runs T-015's own `applyAction({ kind: "provision" })` for each listed id not in the directory, so the records, audit entry and single `workspace.provisioned` are the webhook's; each commits with a `processed_events` mark `backfill:<BuildBase id>` (handler `webhooks.buildbase`). Exactly once: the directory's unique instance section makes a concurrent webhook or backfill a `duplicate`, counted as skipped. Directory entries (active or archived) and ids that are not BuildBase ids are skipped. `backfillOnWorker(env, call)` and `setBackfillClock` (tests) in `worker.ts`; exported from `platform/provisioning/index.ts`.
- Step 3: `POST /v1/provisioning/backfill` (`instance_settings.update`, `recentSignIn: true`) in `apps/api/src/http/routes/provisioning/`, registered in `routes/index.ts`, answers `{ provisioned, skipped }` (`ProvisioningBackfill`). `PUT /v1/webhooks/buildbase/secret` runs the backfill once after saving; judgment call: the save never fails because of the backfill (a failure is logged as a warning with its code only, and the admin can run the route), and its answer is unchanged. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated (`backfillProvisioning`); `openapi.test.ts` path list gains `/v1/provisioning/backfill`. Tests (`apps/api/src/http/routes/provisioning/backfill.test.ts`): `AC-F012-1 T-078 provisions each workspace no webhook provisioned, exactly as workspace.created does` (records, audit and event compared with a webhook-provisioned workspace), `AC-F012-1 T-078 members can act in a backfilled workspace`, `T-078 leaves provisioned and archived workspaces unchanged, and a second run changes nothing`, `AC-F012-1 CL-EVENT-03 T-078 provisions exactly once when a webhook arrives at the same time`, `CL-EVENT-04 T-078 the events carry the request's correlation id`, `T-078 lists the workspaces with the service session, never a person's`, `T-078 answers 503 and provisions nothing when BuildBase ends the service session; the next run works`, `CL-SEC-01 T-078 needs instance_settings.update and a recent sign-in`, `CL-SEC-02 T-078 logs counts only: no session id, token or secret`; (`secret-backfill.test.ts`): `AC-F012-1 T-078 runs the backfill once, provisioning the workspaces created before it`, `T-078 saves the secret even when the backfill cannot reach BuildBase, and logs the code`. Harness in `routes/provisioning/fixtures/backfill-api.ts`.
- Step 4: docs/permissions.md lists `POST /v1/provisioning/backfill` under `instance_settings.update`; T-015's `AC-F012-3 lists exactly the permission keys the routes check` and `AC-F012-3 checks its key through BuildBase` cover the new route.
- `pnpm verify` green (format, lint, typecheck; unit tests unchanged counts; Workers tests @ce/api 311; budgets API 246 of 3072 KB, app initial JS 203 of 250 KB). No UI, so no screenshots or e2e.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers; HTTP status codes only). 04 pass: BuildBase's answer parsed with zod; the route takes no body; stored records through T-015's schemas. 05 pass: failures are AppError (`dependency.unavailable`, the guards' codes); the one caught failure (backfill after saving the secret) is logged by code, by design. 06 pass: core logger only; logs carry counts and codes, never session ids, tokens or secrets (tested). 07 pass (largest new file 217 lines; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass: created only under the Creates paths; edited only May edit files plus always-editable `openapi.json`, `packages/client/src/generated/**`, TASKS.md and CHANGE-REQUESTS.md. 03 pass: one `register` line in the route registry. 04 pass: BuildBase is reached only from the facade (`platform/buildbase/`), as docs/ARCHITECTURE.md places it. 05 pass: D1 through the scoped repository (`forInstance()` for the directory and marks, `forWorkspace()` for each workspace's rows). 06 pass: each provisioning commits its rows and `workspace.provisioned` in one batch. 07 n/a. 08 pass: one endpoint added; the secret route's answer unchanged.
- CL-TEST: tests written first and named with ids; the race with webhooks, redelivery (second run) and BuildBase failures covered on local D1 with the fake BuildBase; no test weakened or skipped.
- CL-SEC: 01 pass (`instance_settings.update`, recent sign-in; tested). 02 pass (no secret in code, logs or tests; fake values only). 03 n/a (no new inbound webhook; the receiver is unchanged). 04 n/a. 05 n/a. 06 pass: calls only BuildBase (the test harness fails any other origin).
- CL-EVENT: 01 n/a (no new event type). 02 pass (`workspace.provisioned` carries the id only). 03 pass: exactly once through the directory's unique section and the `processed_events` mark, tested with a concurrent webhook and a second run. 04 pass: the request's correlation id on every event (tested). 05 n/a.
- Change requests: none raised; note added to CR-009 (the backfill depends on the service session).

### T-021 Provider apps

**Status:** done

Kind: fullstack. Size: M. Features: F-017. Depends on: T-020. Completes: F-017.

Console management for any number of Google and Microsoft OAuth apps at instance and workspace level.

Steps:

1. provider_apps schema; CRUD routes; secrets in the vault.
2. Settings screen with redirect URI, Pub/Sub fields and health.

Creates: `apps/api/src/features/provider-apps/**`, `packages/db/src/schema/provider-apps.ts`, `apps/app/src/routes/settings/provider-apps/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/platform/settings/registry.ts`, `packages/core/src/events/catalog.ts`; and the files listed in CR-038 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-15: built against the fakes. No BuildBase call is new (the routes use the existing guards), so CR-009 is not involved. Tests were written with each step, named with their AC and checklist ids.
- Step 1 (API): `packages/db/src/schema/provider-apps.ts` adds `provider_apps` (`app_` id, workspace_id null for an instance app, provider, name, client id, audience, publishing status, tenant id, Pub/Sub topic, secret expiry, `credentials_version`, disabled_at, broken_at, created_by, updated_by; unique name per workspace and per instance) and `provider_app_refresh_failures` (app, mailbox, failed_at); migration `0003_provider_apps.sql` generated by drizzle-kit and locked. `apps/api/src/features/provider-apps/`: `addApp` puts the client secret in the account's vault (`provider_app.<id>.client_secret`), then commits the row, its ownership row (`claimResource`: `shared` in the workspace, `instance` for the instance), an audit entry and `provider_app.added` in one batch (the secret is taken out again if that batch fails); `updateApp` edits details, replaces the secret in the vault, disables or enables, audits without the secret, and new credentials clear Broken; `listForWorkspace` answers the workspace's apps then the instance's, by name; health per app (`health.ts`): disabled, broken, secret expired, testing, secret expiring (PROVIDER_APP_SECRET_WARN_DAYS), active, with mailboxes from `providerAppMailboxes` (T-023 adds its counter), refresh failures of PROVIDER_APP_FAILURE_WINDOW_HOURS (counted up to PROVIDER_APP_FAILURES_COUNTED_MAX) and the days to the Microsoft secret's expiry. For T-022: `recordRefreshFailure` (a query for the coordinator's batch) and `markProviderAppBroken` (mark, audit and `provider_app.broken` in one batch, once per credentials version through a `processed_events` mark). Routes at `/v1/provider-apps` (one `register` line): `GET /` (`settings.read`), `POST /` and `PATCH /{id}` (`settings.update`, recent sign-in), `GET /instance` (`instance_settings.read`), `POST /instance` and `PATCH /instance/{id}` (`instance_settings.update`, recent sign-in); answers carry the redirect URI (`<API>/v1/mailboxes/oauth/callback`, derived from the request per D-024) and only the secret's masked form. Events `provider_app.added` and `provider_app.broken` in `MAIL_EVENT_CATALOG` (`packages/core/src/events/catalog.ts`). Constants `PROVIDER_APP_FAILURE_WINDOW_HOURS`, `PROVIDER_APP_FAILURES_COUNTED_MAX`, `PROVIDER_APP_SECRET_WARN_DAYS`, `PROVIDER_APPS_MAX` added to CONSTANTS.md and the constants module. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated. No new environment variable (D-024): provider credentials are entered by an admin in the app and kept in the vault.
- Step 2 (screen): `apps/app/src/routes/settings/provider-apps/` (`/settings/provider-apps`, from design/screens/Settings.dc.html): what needs attention (Testing, Broken, secret expiring or expired) as notices, a table (app with provider, audience and masked secret or expiry; shared by; mailboxes; last 24 hours; status), a row menu to edit, disable or enable (instance apps for instance admins only), and a side sheet to add or edit with the redirect URI, provider, who may use it (instance admins), name, client id, secret (kept when left empty on edit) and only the provider's own fields (Google: user type, publishing status, Pub/Sub topic with the publisher grant to give; Microsoft: supported accounts, tenant, secret expiry). Loading, empty (one action) and error states. Settings gains a "Mailboxes" section linking to it. `@ce/core` added to the app's dependencies (D-018 `@ce/*`) for PROVIDER_APP_SECRET_WARN_DAYS.
- Workers tests (`apps/api/src/features/provider-apps/`): `add-and-edit.test.ts`: `AC-F017-1 adds a Google app: the secret goes to the vault and shows masked`, `AC-F017-1 edits an app: a new name and a new secret, replaced in the vault and audited`, `AC-F017-1 disables and enables an app; a disabled app is not usable`, `AC-F017-1 refuses details that do not fit the provider, and a name already taken`, `AC-F017-1 a workspace holds at most PROVIDER_APPS_MAX apps`, `AC-F017-2 shows the redirect URI on the API's address, and Google's optional Pub/Sub topic`; `visibility.test.ts`: `AC-F017-3 a workspace sees its own apps first, then the instance's, each by name`, `AC-F017-3 the instance admin adds an instance app that every workspace sees, edits it, and a workspace cannot`, `AC-F017-3 a workspace's app is not reachable through the instance routes`; `health.test.ts`: `AC-F017-4 orders the statuses: disabled, broken, expired, testing, expiring, active`, `AC-F017-4 shows Active, the Testing warning and Broken`, `AC-F017-4 counts the mailboxes using it, in the workspace or across every workspace`, `AC-F017-4 counts refresh failures in the last 24 hours only`, `AC-F017-4 shows the days until a Microsoft secret expires, and warns before it does`; `broken.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers provider_app.added and provider_app.broken with strict id-only payloads`, `AC-F017-4 CL-EVENT-03 CL-EVENT-04 marks an app Broken once, with the report's ids`, `AC-F017-4 a new client secret clears Broken, and a later break is reported again`, `CL-EVENT-03 marks an instance app Broken for every workspace`; `security.test.ts`: `CL-SEC-01 each route names its permission, and every change needs a recent sign-in`, `CL-SEC-01 refuses a caller without the permission or a recent sign-in, changing nothing`, `CL-SEC-02 the client secret never reaches an answer, a log line or the audit log`. Harness in `fixtures/provider-apps-api.ts`.
- Component tests (`apps/app/test/provider-apps.test.tsx`): `AC-F017-3 AC-F017-4 lists the workspace's apps, then the instance's, with health and warnings` (with axe), `CL-UI-04 shows the empty state with the one action, and the problem when loading fails`, `AC-F017-1 AC-F017-2 adds a Google app: the redirect URI, then only Google's fields`, `AC-F017-1 an instance admin adds a single-tenant Microsoft app for every workspace`, `AC-F017-1 edits an app, keeping the saved secret, and shows what the API refused`, `AC-F017-1 disables an app from its row`.
- Browser (F-017's Playwright add-app flow, `apps/app/e2e/provider-apps.e2e.ts`, real API Worker and fake BuildBase): `AC-F017-1 AC-F017-2 AC-F017-4 an admin adds a Google and a Microsoft app and sees their health`, `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`. `pnpm test:e2e`: @ce/app 16 passed, @ce/ui 16 passed, @ce/client 3 passed.
- Screenshots (`pnpm screenshots`, D-024): `docs/screenshots/provider-apps/` `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` (three apps: Brightside Google, Client X Google in Testing, Footnote Microsoft for the instance with its secret expiring), `empty-{375,1280}-{light,dark}.png`, `add-{375,1280}-{light,dark}.png`; `docs/screenshots/settings/` refreshed (the new Mailboxes section). The demo seed defines no permissions, so the screenshot and browser runs grant the documented settings roles to the fake's workspaces (CR-038 item 3).
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 51, @ce/app 63; Workers tests @ce/api 332, @ce/db 11, @ce/testing 3; budgets API 254 of 3072 KB, app initial JS 207 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (four constants added to CONSTANTS.md and the module; no literal policy numbers). 04 pass: bodies and params parsed with zod (`http/schemas.ts`), provider-specific consistency checked in `model.ts` (400 `provider_app.invalid_fields`), stored rows through the scoped repository's types. 05 pass: AppError codes `provider_app.name_taken`, `provider_app.limit_reached`, `provider_app.invalid_fields`; the one caught failure (taking the secret back out of the vault) is logged by code. 06 pass: core logger only; no secret in answers, logs, audit or events (tested). 07 pass (largest file 274 lines, the component tests; kebab-case). 08 pass. 09 pass (no outside dependency; `@ce/core` in the app is `@ce/*`).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-038: created only under the Creates paths plus the new tests, edited May edit files (`packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `packages/core/src/events/catalog.ts`) and always-editable files (CONSTANTS.md, constants `index.ts`, the migration and its meta, `apps/app/package.json`, `pnpm-lock.yaml`, `openapi.json`, client `generated/`, `en.json`, `docs/screenshots/**`, TASKS.md, CHANGE-REQUESTS.md); the rest is listed in CR-038. `apps/api/src/platform/settings/registry.ts` was not needed. 03 pass: one route `register` line and one schema export; the feature exposes `providerAppMailboxes` as its own extension point. 04 pass (no outside calls). 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: add and break commit their state and event in one batch. 07 pass: refresh failures and Broken are reported by the coordinator (T-022) through the exported functions. 08 pass: only new endpoints and events.
- CL-TEST: 01 pass (every AC-F017 criterion has tests named with its id; F-017 complete). 02 pass: fakes only (fake BuildBase in the browser runs; no Google or Microsoft host is called), fake clock and random MASTER_KEY per run. 03 n/a (no adapter). 04: the app's coverage 94.8% lines; the Workers pool measures no coverage, every module of the feature folder is exercised by the tests above. 05 pass (none skipped or weakened; the db tests' exact lists grew, as strict).
- CL-SEC: 01 pass (every route names its key; every change needs a recent sign-in; tested). 02 pass: client secrets only in the vault, masked in answers; fake values in tests. 03 n/a (no webhook). 04 pass: names and ids are rendered as text by React. 05 n/a (no mail). 06 pass (no outside call).
- CL-UI: 01 pass (only @ce/ui components and existing classes; lint). 02 pass (no Letter or marker). 03 pass: sentence case, buttons name their action ("Add a provider app", "Add app", "Save app"), problems say what happened (the API's message, a 403 explained) with the reference. 04 pass: loading, empty and error states (component tests). 05 pass: axe in jsdom and Chromium both themes, labelled controls, radios by label, row menus named "Actions for <app>". 06 pass: 375 and 1280 px, light and dark, no sideways scroll (browser test, screenshots). 07 pass (strings in en.json). 08 pass (data through `@ce/client` hooks).
- CL-DATA: 01 pass (new migration only; guard green). 02 pass: both tables have workspace_id, created_at, updated_at and an index starting with workspace_id. 03 pass: the list reads `provider_apps` by `(workspace_id, name)` (unique index), failures by `(workspace_id, provider_app_id, failed_at)`; both lists are bounded (PROVIDER_APPS_MAX, PROVIDER_APP_FAILURES_COUNTED_MAX). 04 pass (`app_` ids). 05 n/a (no large content).
- Change requests: CR-038 raised (files outside the lists, the reused permission keys and other judgment calls, permissions in the demo seed).

### T-022 Mailbox coordinator: tokens and health

**Status:** done

Kind: backend. Size: M. Features: F-021. Depends on: T-021.

The MailboxCoordinator Durable Object owning token refresh, lifecycle states and health.

Steps:

1. Durable Object class and binding.
2. Refresh ahead of expiry; invalid_grant to Reconnect needed; invalid_client marks the app Broken.
3. Credential events per the lifecycle table.
4. Handle `workspace.archived`: stop refreshing tokens and checking health for the workspace's mailboxes, and check `isWorkspaceActive(db, ws)` (`apps/api/src/platform/provisioning/`) before any refresh (AC-F012-2, CR-027).

Creates: `apps/api/src/objects/mailbox-coordinator/**`

May edit: `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `packages/core/src/events/catalog.ts`, `apps/api/src/events/handlers/index.ts`; and the files listed in CR-040 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, the vault with a random MASTER_KEY, a fake clock and a scripted token refresher standing in for Google and Microsoft (no provider host is called). No BuildBase call is new, so CR-009 is not involved. Judgment calls and files outside the lists are in CR-040.
- Step 1: `MailboxCoordinator` (`apps/api/src/objects/mailbox-coordinator/index.ts`), a SQLite-backed Durable Object, one per mailbox (`coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId)`, named by the mailbox id), exported from `apps/api/src/index.ts`; binding `MAILBOX_COORDINATOR` and migration tag `v1` (`new_sqlite_classes`) in `apps/api/wrangler.jsonc` for the deployed Worker and `env.dev` (`wrangler deploy --dry-run` lists the binding for both). Cloudflare creates the namespace on deploy; no resource was created by hand and the token was not used. RPC: `track` (T-023 calls it after saving the tokens with `saveMailboxTokens`; a second call is a reconnect), `status`, `accessToken({ rejected })` (answers the saved token, refreshing first inside TOKEN_REFRESH_SKEW_SECONDS or after a 401; concurrent callers share one refresh) and `stop`. Its storage keeps ids, expiry, health (`healthy`, `degraded`, `reconnect_needed`, `stopped`), whether sends are paused and the failures in a row; the tokens stay in the vault of the mailbox's workspace (`mailbox.<id>.access_token`, `.refresh_token`).
- Step 2: `refresh.ts` asks `isWorkspaceActive` first, then the issuing provider app (`findApp`; a disabled, Broken or missing app is not asked and the mailbox is Degraded at once), its client secret from the app's vault (workspace or instance) and the refresh token, and calls the provider's `TokenRefresher` (the port in `refresher.ts`, registered per provider with `tokenRefreshers.define`, answer parsed with zod). `refreshed` replaces the access token (and a rotated refresh token, in place) and schedules the next alarm TOKEN_REFRESH_SKEW_SECONDS before the new expiry; `invalid_grant` (or a refresh token missing from the vault) sets Reconnect needed, pauses sends and stops the alarm; `invalid_client` calls `markProviderAppBroken` (once per credentials version) and Degrades the mailbox; a 429, 5xx or timeout commits `recordRefreshFailure` with `credential.refresh_failed` in one batch, retries along RETRY_DELAYS_SECONDS (the last delay repeats) and shows Degraded after TOKEN_REFRESH_DEGRADED_AFTER (new constant, 3, in CONSTANTS.md and the constants module); a thrown or unreadable answer, or no refresher, is `unavailable` and retried without counting against the app. Reconnect (`track` again) replaces the tokens, clears failures and resumes sends.
- Step 3: events in `MAIL_EVENT_CATALOG` (`packages/core/src/events/catalog.ts`), topic `mail`, subject `mailbox:<id>`, actor `mailbox_coordinator`: `credential.refreshed`, `credential.refresh_failed`, `credential.revoked`, `mailbox.health_changed`, `mailbox.paused`, `mailbox.resumed` (ids and small facts only). `credential.connected` and `credential.removed` are T-023's (F-018).
- Step 4: the handler `mailbox_coordinator.workspace_archived` on `workspace.archived` (one line in `apps/api/src/events/handlers/index.ts`) stops the coordinators of the workspace's mailboxes listed through `workspaceMailboxes.define(...)` (T-023 adds its lister; there is no mailboxes table yet); `stop` deletes the alarm, sets `stopped` and emits `mailbox.health_changed` with the event's correlation and causation ids. Every refresh checks `isWorkspaceActive` first, so an archived workspace's coordinator stops without asking the provider even when the handler did not reach it.
- Workers tests (`apps/api/src/objects/mailbox-coordinator/`, harness `fixtures/coordinator.ts`): `refresh.test.ts`: `AC-F021-1 refreshes TOKEN_REFRESH_SKEW_SECONDS before expiry with the issuing app, and replaces the access token`, `AC-F021-1 stores a rotated refresh token in place of the old one, never beside it`, `AC-F021-1 reads an instance app's secret and a Microsoft tenant from the instance`, `AC-F021-1 answers the saved access token until the skew, refreshes first inside it, and at once after a 401`, `AC-F021-1 callers that need a refresh at the same time share one`, `AC-F021-1 invalid_grant sets Reconnect needed, pauses sends and stops refreshing`, `AC-F021-1 a refresh token missing from the vault is Reconnect needed too, without asking the provider`, `AC-F021-1 reconnecting replaces the tokens, resumes sends and refreshes again`; `failures.test.ts`: `AC-F017-4 a 429, 5xx or timeout is retried along RETRY_DELAYS_SECONDS, counted for the app, and Degraded after TOKEN_REFRESH_DEGRADED_AFTER`, `AC-F021-1 the last retry delay repeats, and a 401 while a refresh keeps failing answers refresh_failed`, `AC-F017-4 invalid_client marks the app Broken once and flags every mailbox under it`, `AC-F017-1 a disabled app is not asked; the mailbox is Degraded and recovers once the app is usable`, `T-022 no refresher, a refresher that throws or an unreadable answer is unavailable, retried, and not counted against the app`; `archive.test.ts`: `AC-F012-2 checks isWorkspaceActive before any refresh: an archived workspace's coordinator stops without asking the provider`, `AC-F012-2 CL-EVENT-04 stops the coordinators of the workspace's mailboxes, with the event's ids`, `CL-EVENT-03 a redelivered workspace.archived changes nothing more`; `events.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers the coordinator's events with strict id-only payloads`, `CL-SEC-02 no token or client secret reaches a log line, an event or the audit log`. `apps/api/src/events/registry.test.ts`'s exact handler list gains the new handler.
- AC-F021-1 is covered in full (refresh ahead of expiry, invalid_grant to Reconnect needed with sends paused); AC-F021-2 to AC-F021-4 are T-027's.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 53, @ce/app 63; Workers tests @ce/api 350, @ce/db 11, @ce/testing 3; budgets API 260 of 3072 KB, app initial JS 207 of 250 KB). No UI, so no screenshots or e2e.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (TOKEN_REFRESH_SKEW_SECONDS, RETRY_DELAYS_SECONDS and the new TOKEN_REFRESH_DEGRADED_AFTER from `@ce/core/constants`; unit conversions only). 04 pass: `track` input, stored state, the refresher's answer and the event payload all parsed with zod. 05 pass: AppError throughout; the two caught failures (refresher or vault unavailable; an error ending a refresh) are logged by code and kind, the second rethrown so Cloudflare retries the alarm. 06 pass: core logger only; ids, codes and kinds only, never a token or secret (tested). 07 pass (largest file 265 lines, the test harness; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-040: created only under `apps/api/src/objects/mailbox-coordinator/**`; edited May edit files (`apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `packages/core/src/events/catalog.ts`, `apps/api/src/events/handlers/index.ts`) and always-editable files (CONSTANTS.md, constants `index.ts`, TASKS.md, CHANGE-REQUESTS.md); `packages/core/src/constants/table.ts` and `apps/api/src/events/registry.test.ts` are listed in CR-040. 03 pass: one export and binding, one handler line; T-021's `recordRefreshFailure` and `markProviderAppBroken` used as exported; `tokenRefreshers` and `workspaceMailboxes` are the coordinator's own extension points. 04 pass: no provider is called from apps/api; the refresh goes through the `TokenRefresher` port that the adapters fill (CR-040). 05 pass: D1 only through `forWorkspace`/`forInstance` (vault, provider apps, outbox). 06 pass: each change commits its events in one batch, the failure row with `credential.refresh_failed`. 07 pass: all token work for a mailbox runs in its coordinator; waits are Durable Object alarms. 08 pass: only new events and exports.
- CL-TEST: 01 pass (AC-F021-1, and the AC-F012-2 and AC-F017-4 parts this task touches, tested by id). 02 pass: fakes only (scripted refresher, recording queues), fake clock set far ahead so no real alarm fires by itself (tests run it with `runDurableObjectAlarm`), random MASTER_KEY per run. 03 n/a (no adapter). 04: the Workers pool measures no coverage; every module of the folder is exercised by the tests above. 05 pass (none skipped or weakened; the registry list grew, as strict).
- CL-SEC: 01 n/a (no route). 02 pass: tokens and client secrets only in the vault, read with `reveal()` only to hand to the refresher; none in logs, events, audit or DO storage (tested). 03 n/a (no webhook). 04 n/a. 05 n/a (no mail read). 06 pass (no outside call; the provider is reached only through an adapter's refresher).
- CL-EVENT: 01 pass (six types registered at version 1 with strict schemas; tested). 02 pass (noun.past_tense_verb; ids, reasons, counts and times only). 03 pass: the handler runs under the runtime's `processed_events` mark and `stop` is a no-op the second time (redelivery tested); `provider_app.broken` stays once per credentials version (tested with two mailboxes). 04 pass: the archived event's correlation and causation ids reach `mailbox.health_changed`; `track`'s correlation id reaches `mailbox.resumed` (tested). 05 n/a (no payload changed).
- Change requests: CR-040 raised (non-blocking).

### T-023 Mailbox connection

**Status:** done

Kind: fullstack. Size: M. Features: F-018. Depends on: T-022.

OAuth connect through a chosen provider app, SMTP and IMAP credential connect, uniqueness, removal.

Steps:

1. OAuth state in KV with PKCE; callback route; mailbox and credential rows.
2. SMTP and IMAP test-before-save.
3. Connect screens from design/screens/Onboarding.dc.html.
4. Handle `workspace.archived`: stop the workspace's mailboxes, and refuse to connect, sync or send for a workspace that `isWorkspaceActive(db, ws)` reports inactive (AC-F012-2, CR-027).
5. Ownership (CR-028): record each mailbox with `claimResource` in the batch that creates it; never sync or send from a mailbox whose state is not `active`; set it `active` again when its owner reconnects it.

Creates: `apps/api/src/features/mailboxes/**`, `packages/db/src/schema/mailboxes.ts`, `apps/app/src/routes/mailboxes/connect/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/events/handlers/index.ts`; and the files listed in CR-041 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1, KV and the MailboxCoordinator (T-022), the vault with a random MASTER_KEY, a fake clock, and scripted stand-ins for the provider's OAuth endpoints and the SMTP and IMAP servers (no Google, Microsoft or mail host is called; T-024's fakes do not exist yet). No BuildBase call is new (the routes use the existing guards), so CR-009 is not involved. No new environment variable (D-024): provider credentials stay in the vault, the redirect URI and the return origin are derived from the request. Files outside the lists and judgment calls are in CR-041.
- Step 1 (OAuth): `packages/db/src/schema/mailboxes.ts` adds `mailboxes` (`mbx_` id, address in lower case, display name, provider `google`/`microsoft`/`smtp`, the issuing provider app and its scope, connected by and at, removed at; unique index over connected addresses, indexes `(workspace_id, address)` and `(workspace_id, provider_app_id)`), `mailbox_credentials` (OAuth scopes, or the SMTP and IMAP servers and sign-in name; never a secret) and the instance-scoped `mailbox_app_links`; migration `0004_mailboxes.sql` generated by drizzle-kit and locked. `apps/api/src/features/mailboxes/`: `POST /v1/mailboxes/oauth/start` checks the workspace is active and the app usable (`usableApp`: the workspace's own app, else the instance's; not disabled, Broken or expired) and its provider has a connector, then `issueState` keeps a 32-byte state with a PKCE verifier in KV under the state's SHA-256 for OAUTH_STATE_TTL_SECONDS (also checked against the clock) and answers the connector's authorization URL with the S256 challenge; `GET /v1/mailboxes/oauth/callback` (CR-038's redirect URI, public: the state stands for the member) takes the state once, exchanges the code with the verifier and the app's client secret from the vault, then `connectMailbox` saves the tokens with `saveMailboxTokens` and commits the mailbox, its credential row, its ownership row (`claimResource`, personal or shared), the instance link, an audit entry, `mailbox.connected` and `credential.connected` in one batch (tokens wiped if it fails), calls the coordinator's `track`, and sends the person back to the app origin that started with `connected` or `problem`. The same address in the same workspace is a reconnect by its owner only: secrets replaced in place, the mailbox `active` again (CR-028), `credential.connected` with `reconnect: true`. An address connected in another workspace is refused (`mailbox.address_taken`, 409) and the new tokens are revoked again; `invalid_client` marks the app Broken. The provider calls go through the `oauthConnectors` port (CR-041), which T-025 and T-056 fill; until then 503 `mailbox.provider_unavailable`. `GET /v1/mailboxes/connect-options` lists the usable apps by name, the workspace's first, what this server can connect and the ports; `GET /v1/mailboxes` the member's own mailboxes and the shared ones with their status (ownership state, else the coordinator's health). Events `mailbox.connected`, `credential.connected` and `credential.removed` in `MAIL_EVENT_CATALOG`. Constants `SMTP_PORTS`, `IMAP_PORTS` and `MAILBOXES_MAX` added to CONSTANTS.md and the constants module. `mailboxes.connect` moved into docs/permissions.md's checked keys. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated (the callback is hidden from both: it answers a 302).
- Step 2 (SMTP and IMAP): `POST /v1/mailboxes/smtp` (recent sign-in) accepts only SMTP_PORTS (465 TLS, 587 STARTTLS) and IMAP_PORTS (993 TLS), refuses a host that is not a server name, asks the `mailServerTesters` port (T-026 fills it; 503 until then) to sign in to both, and saves only after `ok`: the password in the vault (`mailbox.<id>.password`), the servers in `mailbox_credentials`. `refused` and `unreachable` answer 422 naming the server; an unreadable tester answer 502.
- Step 3 (screen): `apps/app/src/routes/mailboxes/connect/` (`/mailboxes/connect`, from design/screens/Onboarding.dc.html; the domain panel is T-028's): who sees its mail (private or shared), Google and Microsoft rows with the app picked by name when several, a link to Provider apps when none is set up and a note when this server has no adapter yet, the SMTP and IMAP form with the accepted ports, the outcome the callback reports, and the connected mailboxes with status and Remove (confirm dialog). Loading, empty and error states.
- Step 4 (`workspace.archived`): this feature's `mailboxLister` is defined into T-022's `workspaceMailboxes` (and `mailboxCounter` into T-021's `providerAppMailboxes`) from `src/http/routes/index.ts`, so the coordinator's handler stops the workspace's connected mailboxes; start, callback and SMTP connect refuse an inactive workspace (`mailbox.workspace_inactive`); `usableMailbox` (exported for sync and send) refuses an archived workspace.
- Step 5 (ownership): each mailbox is claimed with `claimResource` in the batch that creates it; `usableMailbox` refuses a mailbox that is removed or whose state is not `active`; the owner's reconnect sets it `active` again. Removal (`DELETE /v1/mailboxes/{id}`, owner only, recent sign-in) stops the coordinator, revokes the tokens through the connector (best effort, reported as `revokedAtProvider`), wipes the vault, marks the mailbox removed, deletes its credential, ownership and link rows, and commits an audit entry and `credential.removed`. Moving or pausing enrolments is T-039's, on `credential.removed` (CR-041).
- Demo data: the `mailboxes` writer in DEMO_WRITERS seeds the owner's address over SMTP and IMAP, shared (no password stored); `DEMO_ROLE_PERMISSIONS` grants `mailboxes.connect` to admin and member/editor.
- Workers tests (`apps/api/src/features/mailboxes/`, harness `fixtures/mailboxes-api.ts`, `flows.ts`, `scripted.ts`): `oauth.test.ts`: `AC-F018-1 starts with a one-time state and a PKCE S256 challenge, kept for OAUTH_STATE_TTL_SECONDS`, `AC-F018-1 records the issuing provider app; tokens go to the vault and the coordinator tracks them`, `AC-F018-1 a state works once and only within OAUTH_STATE_TTL_SECONDS`, `AC-F018-1 a declined sign-in or a refused code connects nothing and says why`, `AC-F018-1 AC-F017-4 an instance app's mailbox is counted for the workspace and for the instance`, `AC-F018-1 refuses an unknown app, and an app the provider refused (Broken)`; `uniqueness.test.ts`: `AC-F018-2 refuses an OAuth mailbox connected in another workspace, with a clear message, and revokes the new tokens`, `AC-F018-2 refuses an SMTP mailbox connected in another workspace, whatever its case`, `AC-F018-2 a removed mailbox's address may be connected in another workspace`, `AC-F018-1 the owner reconnects: tokens replaced in place, the mailbox active again`, `AC-F018-2 another member cannot take over a connected address`; `smtp.test.ts`: `AC-F018-3 tests both servers before saving, then keeps the password in the vault`, `AC-F018-3 only ports 465, 587 and 993 are accepted; the servers are not asked otherwise`, `AC-F018-3 saves nothing when a server refuses the sign-in or cannot be reached`, `AC-F018-3 refuses a host that is not a server name, before any test`; `remove.test.ts`: `AC-F018-4 revokes the tokens at the provider, wipes them and stops the coordinator`, `AC-F018-4 removes an SMTP mailbox and its password; a provider that fails does not stop a removal`, `AC-F018-4 only the mailbox's owner removes it; a removed mailbox is gone`; `archive.test.ts`: `AC-F012-2 workspace.archived stops the coordinators of the workspace's connected mailboxes`, `AC-F012-2 refuses to connect, sync or send for an archived workspace`, `AC-F012-2 never syncs or sends from a mailbox that is removed or not active (CR-028)`; `security.test.ts`: `CL-SEC-01 each route names its permission; a password or a removal needs a recent sign-in`, `CL-SEC-02 no token or password reaches an answer, a log line, the audit log or an event`, `AC-F013-1 a member sees their own mailboxes and the shared ones, not another's private one`, `CL-EVENT-01 CL-EVENT-02 registers mailbox.connected, credential.connected and credential.removed with strict id-only payloads`; `unavailable.test.ts`: `AC-F018-1 AC-F018-3 answers 503 for a provider or SMTP without an adapter, saving nothing`, `AC-F017-3 lists the usable apps, the workspace's own first and then the instance's, and what is available`. Seed: `T-023 seeds the owner's sending mailbox, connected with SMTP and IMAP and shared` (`packages/testing/src/seed/demo/seed.test.ts`).
- Component tests (`apps/app/test/mailbox-connect.test.tsx`): `AC-F017-3 AC-F018-1 connects through the Google app picked by name, as a shared mailbox` (with axe), `AC-F018-3 connects with SMTP and IMAP on an accepted port, and shows what the API refused`, `AC-F018-2 shows the outcome the provider's return reports`, `AC-F018-4 removes your own mailbox after you confirm what removal does`, `CL-UI-04 shows loading, then the empty list, and a problem when the options fail`.
- Browser (`apps/app/e2e/mailbox-connect.e2e.ts`, real API Worker and fake BuildBase): `AC-F018-1 AC-F018-3 without mail adapters, the screen says so and nothing can be saved untested`, `AC-F018-4 the owner removes the demo's mailbox after confirming` (seeded with `pnpm seed:demo --persist-to`), `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`. A real OAuth or SMTP connect in the browser waits for the adapters (T-025, T-026, T-056); the flows are covered by the Workers tests above. `pnpm test:e2e`: @ce/app 19 passed, @ce/ui 16 passed, @ce/client 3 passed.
- Screenshots (`pnpm screenshots`, D-024; `apps/app/e2e/mailbox-connect-shots.ts`): `docs/screenshots/mailbox-connect/` `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` (as the server is today: no mail adapter installed, the demo's founder@example.com connected and shared), `adapters-{375,1280}-{light,dark}.png` (the same screen with the API's options marked available, as it will look once T-025, T-026 and T-056 land: Brightside Google and Client X Google to pick from), `smtp-{375,1280}-{light,dark}.png` (the SMTP and IMAP form open). The run also re-rendered provider-apps, setup and start-error (dates and rendering only; those screens did not change).
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 54, @ce/app 68; Workers tests @ce/api 377, @ce/db 11, @ce/testing 3; budgets API 272 of 3072 KB, app initial JS 208 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (OAUTH_STATE_TTL_SECONDS, SMTP_PORTS, IMAP_PORTS, MAILBOXES_MAX from `@ce/core/constants`; the STARTTLS port is a protocol fact named in `smtp/connect.ts`; unit conversions only). 04 pass: bodies, params and the callback query parsed with zod; the stored state, the connector's exchange and revoke answers, the authorization URL and the tester's answer parsed with zod (an unreadable answer is `mailbox.provider_failed`). 05 pass: AppError codes `mailbox.*` (`errors.ts`); the caught failures (secrets left after a failed batch; a revocation that failed) are logged by code and kind. 06 pass: core logger only; no token, password or address in logs, events or audit (tested). 07 pass (largest file 273 lines, `connect.ts`; kebab-case). 08 pass. 09 pass (no dependency added; `zod` was already the app's).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-041: created under the Creates paths plus the tests and fixtures, edited May edit files (`packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `packages/core/src/events/catalog.ts`) and always-editable files (CONSTANTS.md, constants `index.ts`, migration and meta, `openapi.json`, client `generated/`, `en.json`, `docs/screenshots/**`, TASKS.md, CHANGE-REQUESTS.md); the rest is listed in CR-041. `apps/app/src/config/nav.ts` and `apps/api/src/events/handlers/index.ts` were not needed (the coordinator's handler stops the mailboxes this feature lists). 03 pass: one route `register` line, one schema export, and the lister and counter defined into T-022's and T-021's registries; the feature exposes `oauthConnectors`, `mailServerTesters` and `usableMailbox`. 04 pass: no provider is called from apps/api; every provider call goes through a port the adapters fill (CR-041). 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: connect, reconnect and removal commit their rows and events in one batch. 07 pass: token refresh and the stop on removal or archive go through the mailbox's coordinator. 08 pass: only new endpoints, events and exports.
- CL-TEST: 01 pass (AC-F018-1 to AC-F018-4 tested by id; F-018 is completed by T-040; AC-F018-4's enrolment move waits for T-039, CR-041). 02 pass: scripted connector and tester (no outside host), fake clock, random MASTER_KEY per run, fake BuildBase in the browser runs. 03 n/a (no adapter; ports only). 04: the app's coverage 96.3% lines; the Workers pool measures no coverage, every module of the feature folder is exercised by the tests above. 05 pass (none skipped or weakened; the exact lists in the db, openapi and seed tests grew, as strict).
- CL-SEC: 01 pass (every route names its key; SMTP connect and removal need a recent sign-in; the callback is public and checks the one-time state; tested). 02 pass: tokens and passwords only in the vault, never answered back; fake values in tests. 03 pass: the callback is verified by the one-time state (hashed key, TTL, deleted when taken) and PKCE before anything is parsed further; replays answer 400 (tested). 04 pass: addresses and names are rendered as text by React. 05 pass: no mail is read or stored; members list only their own and shared mailboxes (tested). 06 pass (no outside call; providers are reached only through adapters).
- CL-UI: 01 pass (only @ce/ui components and existing classes; lint). 02 pass (no Letter or marker). 03 pass: sentence case; buttons name their action ("Connect with Google", "Test and connect", "Remove"); problems say what happened and how to fix it, with the reference. 04 pass: loading, empty and error states (component tests). 05 pass: axe in jsdom and Chromium both themes, labelled controls, radios by label, Remove buttons named by address. 06 pass: 375 and 1280 px, light and dark, no sideways scroll (browser test, screenshots). 07 pass (strings in en.json). 08 pass (data through `@ce/client` hooks).
- CL-DATA: 01 pass (new migration only; guard green). 02 pass: the three tables have workspace_id, created_at, updated_at and an index starting with workspace_id. 03 pass: the list reads `mailboxes` by `(workspace_id, address)` and the ownership rows by `resource_scopes_workspace_type`, both bounded by MAILBOXES_MAX; app counts by `(workspace_id, provider_app_id)` and the links' `(workspace_id, provider_app_id)`. 04 pass (`mbx_` and `app_` ids). 05 n/a (no large content).
- CL-EVENT: 01 pass (three types at version 1 with strict schemas; tested). 02 pass (noun.past_tense_verb; ids, kinds and flags only, no address). 03 n/a (no new handler; the coordinator's `workspace.archived` handler is T-022's, exercised here through the real lister). 04 pass: the request's correlation id is on every event and reaches the coordinator's `track` and `stop`. 05 n/a (no payload changed).
- Change requests: CR-041 raised (non-blocking).

### T-024 Mail fakes and mailbox contract suite

**Status:** done

Kind: test. Size: M. Features: F-019, F-020. Depends on: T-022.

Fake Gmail API, fake SMTP and IMAP servers, and the shared MailboxAdapter contract tests.

Steps:

1. Fakes with send, history, threads and mailbox state.
2. Contract suite every mailbox adapter must pass.

Creates: `packages/testing/src/fakes/gmail/**`, `packages/testing/src/fakes/smtp-imap/**`, `packages/adapters/src/mail/contract/**`, `packages/adapters/src/registry.ts`

May edit: `packages/testing/src/index.ts`; and the files listed in CR-042 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-TEST.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-16: built and tested with Vitest only; no outside host is reached (the fakes refuse every host but their own) and no Cloudflare resource, environment variable (D-024) or BuildBase call is involved (CR-009 not involved). No screen changed, so no screenshots. Files outside the lists and judgment calls are in CR-042.
- Step 1 (fakes): `packages/testing/src/fakes/gmail/` (`createFakeGmail()`, exported from `@ce/testing` and `@ce/testing/fakes/gmail`): an in-memory Google answering on Google's real hosts through `fake.fetch` (any other host throws). Gmail API v1: `profile`, `messages/send` (raw base64url, `threadId`; keeps the sender's Message-ID; delivers to accounts it holds), `messages` (labels, `rfc822msgid:`), `messages/{id}` (raw, metadata, minimal, full), `threads/{id}`, `history` (paging, 404 below the expiry floor), `watch` and `stop`; threads follow Gmail's rules (thread id named on send, a referenced message, same subject); each call needs a live access token with a read or send scope; scripted 401/403/429/500/503. OAuth: consent (`/o/oauth2/v2/auth`, PKCE S256, declinable), `/token` (code exchange once with the verifier, refresh, `invalid_grant`, `invalid_client`), `/revoke`, userinfo, and `/oauth2/v3/certs`; Pub/Sub push requests signed with an RS256 OIDC token from a per-fake key (`pushNotification`, `signGoogleToken`). Controls: `addAccount`, `grant`, `deliver`, `submitted`, `labelled`, `findByMessageId`, `expireHistory`, `failNext`, `revokeGrants`, `expireAccessTokens`, `declineNextConsent`, `requests` (https or not). Fixed fake values and Google's documented lifetimes in `fixtures/google.ts`. `packages/testing/src/fakes/smtp-imap/` (`createFakeMailServers()`): in-memory sockets shaped like Workers' `connect()` (`readable`, `writable`, `opened`, `closed`, `startTls()`), simulated TLS; SMTP on 465 (TLS) and 587 (STARTTLS; AUTH and MAIL refused before it), AUTH PLAIN and LOGIN, MAIL FROM only as the signed-in address, RCPT, DATA with dot-unstuffing, local delivery, nothing copied to Sent; IMAP on 993 (TLS only): LOGIN, AUTHENTICATE PLAIN, CAPABILITY, LIST with `\Sent`, SELECT/EXAMINE with UIDVALIDITY and UIDNEXT, STATUS, SEARCH and UID SEARCH (ALL, sets, UID, HEADER, SUBJECT, FROM, TO, SINCE, BEFORE, SEEN, UNSEEN, NOT, OR, groups), FETCH and UID FETCH (UID, FLAGS, INTERNALDATE, RFC822.SIZE, RFC822, BODY[]/BODY.PEEK[] with HEADER, TEXT, HEADER.FIELDS), APPEND with literals and APPENDUID. Controls: `addAccount`, `deliver`, `folder`, `submissions`, `changeUidValidity`, `failNext` (`auth`, `unavailable`, `rate_limited`, `reject_recipient`), `connections`, `insecureConnections`. `packages/testing/src/index.ts` exports both; `postal-mime` (D-018) added to @ce/testing to read headers.
- Step 2 (contract): `packages/adapters/src/mail/contract/`: the `MailboxAdapter` interface with zod schemas for every value crossing it, `MailboxAdapterContext`, the `mail.*` error codes and `renderMime` (RFC 5322, RFC 2047 words, base64 bodies, stable bytes per Message-ID, header injection refused). The suite (`test/`): `describeMailboxContract(harness)` runs 14 checks, each in a fresh world: `verify`, `unauthorized` (no secret in the error), `no-history`, `changes`, `paging`, `expired` (expired cursor, resync of the given threads only, fresh cursor), `rate-limited` (the retry loses nothing), `unavailable`, `send` (Message-ID, addresses, subject, List-Unsubscribe headers, text), `reply-in-thread` (In-Reply-To, References, provider thread), `sent-copy`, `own-sends`, `header-injection`, `encrypted`. `fixtures/fake-worlds.ts` gives T-025 and T-026 the world controls over the two fakes. `packages/adapters/src/registry.ts`: `registerAdapter(manifest, factory)` on `adapterRegistry` (and `createAdapterRegistry()` for tests): zod-checked manifests (id, kind, provider, name, config schema, secret names, scopes, `allowedFor`), `cold` only for mailbox adapters (D-008), duplicate ids refused, `create(kind, id, context)` parses the config with the manifest's schema; no adapter is installed yet (T-025, T-026, T-056 add one line each). `packages/adapters/src/index.ts` exports the registry and the contract (CR-042).
- Tests (`pnpm --filter @ce/adapters test`, 34): `contract.test.ts`: the whole suite against the in-memory reference adapter (`Memory mailbox contract`, 14 checks), `AC-F019-4 AC-F020-4 holds the checks every mailbox adapter must pass, with unique ids`, and `AC-F019-4 AC-F020-4 fails an adapter that …` for nine flaws (reads history, drops thread headers, no sent copy, sent as inbox, leaks secret, never expires, ignores limit, trusts input, plaintext), each caught by its check; `fake-worlds.test.ts`: `AC-F019-4 drive the fake Gmail: deliver, expire history, fail the next call`, `AC-F020-4 drive the fake SMTP and IMAP host: deliver, change UIDVALIDITY, fail the next sign-in`; `mime.test.ts`: `AC-F019-1 writes the thread headers and the extra headers of an OutgoingMail` and three more; `registry.test.ts`: four, among them `D-008 refuses an adapter kind it does not know, such as an ESP; only mailbox adapters carry cold mail`. @ce/testing (20 new): `gmail-api.test.ts`: `AC-F019-1 a reply joins the thread only with its threadId, its references and the same subject`, `AC-F019-1 keeps the sender's Message-ID, delivers to accounts it knows, and threads their reply`, `AC-F019-2 lists history after a stored position, in pages, with the current history id`, `AC-F019-3 an expired history position answers 404; the profile gives a fresh one`, `AC-F019-2 builds a Pub/Sub push signed by the fake Google key, and watch answers its expiry`, plus token, scope, failure and host checks; `google-oauth.test.ts` (4: consent and PKCE exchange, refusals, refresh until revoked, expired access token); `smtp.test.ts`: `AC-F020-1 refuses plaintext: a TLS port read as plaintext hangs up, 587 wants STARTTLS first` and three more; `imap.test.ts`: `AC-F020-1 speaks only TLS on 993: a plaintext connection is hung up on`, `AC-F020-2 reports UIDVALIDITY and UIDNEXT, and finds messages above the last seen UID`, `AC-F020-3 APPENDs a sent copy to the Sent folder, answering its UID` and two more. These criteria are tested here as the fakes' and the suite's behaviour; F-019 and F-020 are completed by T-025 and T-026, whose adapters must pass the suite, so FEATURES.md is not ticked.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 74, @ce/adapters 34, @ce/app 68; Workers tests @ce/api 377, @ce/db 11, @ce/testing 3; budgets API 272 of 3072 KB, app initial JS 208 of 250 KB).
- CL-CODE: 01 pass (typecheck in @ce/adapters, @ce/testing and the app, which compiles the fakes with the DOM library; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: no policy number in shipped code; the fakes' Google lifetimes live in `fakes/gmail/fixtures/google.ts`, protocol facts (ports 465, 587, 993, base64 line length) are named. 04 pass: `OutgoingMail` is parsed before rendering and must be parsed by adapters (the `header-injection` check); every result an adapter answers has a schema the suite parses it with; the fakes parse their request bodies with zod. 05 pass: AppError codes `mail.*` and `adapter.*`; the suite requires `mail.*` codes for provider failures. 06 pass: no logging added; the suite asserts no secret appears in an adapter's error. 07 pass (largest file 257 lines, `imap-session.ts`; kebab-case). 08 pass. 09 pass: `postal-mime` (D-018) added to @ce/testing only; @ce/adapters already had it.
- CL-TEST: 01 pass (AC-F019-1 to AC-F019-4 and AC-F020-1 to AC-F020-4 each named by at least one test, as the fakes' and the suite's behaviour). 02 pass: only in-memory fakes, fake clock where time matters, deterministic Message-IDs; the fakes refuse real hosts. 03 pass: the suite exists and passes against the reference adapter; there is no real adapter yet. 04: @ce/adapters 98.8% lines, `fakes/gmail` 95.8%, `fakes/smtp-imap` 83.6%. 05 pass (none skipped or weakened).
- Change requests: CR-042 raised (non-blocking).

### T-025 Gmail adapter

**Status:** done

Kind: adapter. Size: M. Features: F-019. Depends on: T-024, T-023. Completes: F-019.

Send in-thread, history polling, optional Pub/Sub push verification, history-expiry recovery.

Steps:

1. Adapter folder with manifest and factory.
2. Polling by default; push route that verifies the Pub/Sub token.
3. Pass the contract suite.

Creates: `packages/adapters/src/mail/gmail/**`, `apps/api/src/http/routes/webhooks/gmail/**`

May edit: `packages/adapters/src/registry.ts`, `apps/api/src/http/routes/index.ts`; and the files listed in CR-043 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake Google from @ce/testing (Gmail API, OAuth endpoints, signing keys and Pub/Sub pushes, on Google's real hosts in-process), local D1 and KV, a fake clock and a random MASTER_KEY; no Google host is called and no mail is sent. No Cloudflare resource, no environment variable (D-024: the push endpoint's audience is derived from the request, Google's credentials stay in the vault) and no new BuildBase call (CR-009 not involved). Files outside the lists and judgment calls are in CR-043.
- Step 1 (adapter): `packages/adapters/src/mail/gmail/`: `manifest.ts` (id `gmail`, kind `mailbox`, provider `google`, config `{ pushTopic }`, scopes `gmail.readonly`, `gmail.send`, `openid`, `email`, `profile`, `allowedFor` cold, replies, notices), `adapter.ts` (`createGmailAdapter`: `verify` reads the profile; `send` parses the OutgoingMail, renders it with the shared `renderMime` and posts it as `raw` with the Gmail `threadId` when the reply has one (AC-F019-1); `currentPosition` is the profile's history id; `readChanges` reads `history.list` from the stored position (`history.ts`, cursor `<id>` or `<id>+<n>`, at most `limit` messages, inbox and Sent only, a 404 is `expired`); `resync` takes a fresh position first, then re-reads each thread by its Gmail thread id, else by `rfc822msgid:` (AC-F019-3); `watch`/`stopWatch` for push mode), `api.ts` (https only; 401/403 `mail.unauthorized`, 429 `mail.rate_limited`, 5xx and network `mail.unavailable`, other 4xx `mail.rejected`, unreadable `mail.bad_response`; every answer parsed with zod in `schemas.ts`), `sync-plan.ts` (`gmailSyncPlan`: poll every GMAIL_POLL_SECONDS without push; with push, renew the watch every GMAIL_WATCH_RENEW_HOURS and read every CATCHUP_SYNC_MINUTES), `oauth/` (Google's consent URL with PKCE S256 and offline access, code exchange reading the address and name from userinfo, revocation, and the refresh with Google's errors mapped to `invalid_grant`, `invalid_client`, `transient`). One line in `packages/adapters/src/registry.ts` installs it (`registerAdapter(gmailManifest, createGmailAdapter)`). `apps/api/src/http/routes/index.ts` registers Google's connector with T-023's `oauthConnectors` and its refresher with T-022's `tokenRefreshers` (CR-040, CR-041), so Google mailboxes connect and refresh.
- Step 2 (polling and push): polling is the default (D-009): the adapter reads from the stored position, and `gmailSyncPlan` gives the cadence; scheduling the reads on the coordinator belongs to the inbound sync (T-031, CR-043). Push: `POST /v1/webhooks/gmail/{account}/{providerAppId}` (`apps/api/src/http/routes/webhooks/gmail/`, public, registered with one line) verifies Pub/Sub's Google OIDC token before reading the body (`push/verify.ts`: RS256 against Google's published keys, issuer, `aud` = this endpoint, verified service account, not expired), then finds the app (Google, with a Pub/Sub topic, else 404) and its connected mailbox by address (an instance app's through `mailbox_app_links`), asks `usableMailbox` (CR-041), and commits `mail.notification_received` (`{ mailboxId, provider, source: "push" }`, new in `MAIL_EVENT_CATALOG`, topic `mail`) to wake the sync. A push seen before (subscription and message id kept hashed in KV while its token lives) answers `replayed`; an address no usable mailbox has answers `ignored`, so Pub/Sub stops retrying. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Step 3 (contract): the Gmail adapter passes all 14 checks of the shared suite against the fake Gmail (`contract.test.ts`, harness `fixtures/gmail-world.ts` over T-024's `gmailControls`).
- Tests (`pnpm --filter @ce/adapters test`, 33 new): `contract.test.ts`: `AC-F019-4 verify: …` through `AC-F019-4 encrypted: …` (14); `adapter.test.ts`: `AC-F019-1 sends a reply with the Gmail thread id plus In-Reply-To and References`, `AC-F019-1 a first email names no thread, so Gmail starts a new one`, `AC-F019-2 reads the history from the stored position, and only what came after it`, `AC-F019-2 continues a page from its cursor, and keeps a part-read history record`, `AC-F019-3 a cursor this adapter did not issue is treated as expired`, `AC-F019-3 an expired position re-reads the threads by Message-ID, then answers a fresh position`, `AC-F019-2 push mode starts and stops the mailbox's watch on the app's topic`, `T-025 maps Google's failures onto the mail errors, naming no token`, `T-025 is installed in the API's adapter registry as the Google mailbox adapter`; `sync-plan.test.ts`: `AC-F019-2 polls the history every GMAIL_POLL_SECONDS by default`, `AC-F019-2 with push on, renews the watch every GMAIL_WATCH_RENEW_HOURS and still catches up`; `oauth/google.test.ts`: `AC-F018-1 asks for offline access with PKCE S256 and the Gmail scopes`, `AC-F018-1 exchanges the code with the verifier and reads the account's address and name`, `T-025 refreshes with the issuing app until the grant is revoked`, `T-025 a 429, a 5xx or an unreachable Google is transient; an unreadable answer is not trusted`; `push/verify.test.ts`: `AC-F019-2 accepts a push Pub/Sub signed for this endpoint, then reads the mailbox and history id`, `AC-F019-2 CL-SEC-03 refuses a missing, malformed or forged token`, `AC-F019-2 CL-SEC-03 refuses a token for another endpoint, issuer or account, or out of date`, `T-025 reads only a well-formed Pub/Sub envelope naming a mailbox`. Workers tests (`apps/api/src/http/routes/webhooks/gmail/push.test.ts`, harness `fixtures/gmail-push-api.ts` over T-023's mailboxes harness): `AC-F019-2 a verified push wakes the mailbox's sync with mail.notification_received`, `AC-F019-2 an instance app's push finds the mailbox in its workspace`, `AC-F019-2 CL-SEC-03 refuses an unsigned or forged push before reading it, and logs it`, `CL-SEC-03 a push received before wakes nothing more`, `AC-F019-2 acknowledges a push for an address it does not serve, or a mailbox that may not sync`, `AC-F019-2 answers 404 for an app without push, and 400 for a signed body that names no mailbox`. F-019 is completed: AC-F019-1 to AC-F019-4 each have tests by id (AC-F019-2's periodic timer is scheduled by T-031 from `gmailSyncPlan`, CR-043); FEATURES.md ticks are left to a person.
- Browser: `apps/app/e2e/mailbox-connect.e2e.ts`'s first check now expects Google to wait only for a provider app (CR-043). `pnpm test:e2e`: @ce/app 19 passed, @ce/ui 16 passed, @ce/client 3 passed.
- Screenshots (`pnpm screenshots`, D-024): no screen's code changed, but Connect a mailbox now shows Google connectable, so `docs/screenshots/mailbox-connect/` `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` are re-rendered (the demo's Brightside Google and Client X Google to pick from; Microsoft and SMTP still unavailable). The other screens' re-renders differed only in rendering and were not kept.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 74, @ce/adapters 67, @ce/app 68; Workers tests @ce/api 383, @ce/db 11, @ce/testing 3; budgets API 278 of 3072 KB, app initial JS 208 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: GMAIL_POLL_SECONDS, GMAIL_WATCH_RENEW_HOURS, CATCHUP_SYNC_MINUTES, MAILBOXES_MAX and WEBHOOK_REPLAY_WINDOW_SECONDS from `@ce/core/constants`; HTTP statuses and unit conversions are named. 04 pass: every Gmail, token, userinfo, JWKS and Pub/Sub answer parsed with zod; the OutgoingMail parsed before sending (`mail.rejected`); the push route's params by its schema and its body only after verification. 05 pass: AppError codes `mail.*`, `gmail.push_unverified`, `validation.invalid_input`, `resource.not_found`; conversions to outcomes (`transient`, `failed`, `expired`) are documented outcomes, not swallowed errors. 06 pass: core logger only; the route logs the refusal reason and mailbox id, never an address or token; errors carry statuses only (contract `unauthorized` check). 07 pass (largest file 139 lines, `oauth/google.ts`; kebab-case). 08 pass. 09 pass (no dependency added; WebCrypto verifies the token).
- CL-ARCH: 01 pass (lint boundaries; apps/api imports `@ce/adapters/mail/gmail`). 02 pass with CR-043: created under `packages/adapters/src/mail/gmail/**` and `apps/api/src/http/routes/webhooks/gmail/**`, edited the May edit files (`registry.ts`, `src/http/routes/index.ts`) and always-editable files (`openapi.json`, client `generated/`, `docs/screenshots/**`, TASKS.md, CHANGE-REQUESTS.md); the rest is listed in CR-043. 03 pass: one `registerAdapter` line, one `register` line, Google's connector and refresher defined into T-023's and T-022's registries. 04 pass: every Google call (Gmail API, token, revoke, userinfo, keys) is in `packages/adapters`; the route passes Workers' fetch in. 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: the wake-up is an event committed through the unit of work. 07 pass: the push only emits; reading is the coordinator's sync (T-031). 08 pass: only a new endpoint, a new event and new exports.
- CL-TEST: 01 pass (AC-F019-1 to AC-F019-4 named by tests). 02 pass: fake Google from @ce/testing, fake clock, no real provider; the fake refuses other hosts and every request was https (asserted). 03 pass: the Gmail adapter passes the shared contract suite. 04: `packages/adapters/src/mail/gmail` 96.4% lines; the Workers pool measures no coverage, every module of the webhook folder is exercised by its tests. 05 pass (none skipped or weakened; the registry, OpenAPI and e2e expectations changed with the product, as strict as before, CR-043).
- CL-SEC: 01 pass (the push route is `public` and verified by token; no other route added). 02 pass: tokens only from the vault through the coordinator's `accessToken()`; client secrets from the vault; none in errors, logs or events (tested). 03 pass: the token is verified before the body is read; forged, foreign-key, wrong-audience, wrong-issuer, non-service-account and expired tokens are refused with 401 and logged; replays answer `replayed` and wake nothing (tested). 04 pass: fetched mail is returned as raw bytes, never interpreted; the push's history id is not trusted. 05 pass: nothing is stored from mail here; the push carries only a mailbox id, and a mailbox that may not sync is ignored. 06 pass: only Google's hosts (an allowed mail provider) over https.
- Change requests: CR-043 raised (non-blocking).

### T-026 SMTP and IMAP adapter

**Status:** done

Kind: adapter. Size: L. Features: F-020. Depends on: T-024, T-023. Completes: F-020.

SMTP submission and IMAP reading over Workers TCP sockets with TLS, plus Sent-folder append.

Steps:

1. Pick or write a TCP-socket IMAP client; record the choice in docs/plan/DECISIONS.md.
2. Adapter with manifest; pass the contract suite.

Creates: `packages/adapters/src/mail/smtp-imap/**`

May edit: `packages/adapters/src/registry.ts`, `docs/plan/DECISIONS.md`; and the files listed in CR-044 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake SMTP and IMAP servers from @ce/testing (in-memory sockets shaped like Workers' `connect()`, simulated TLS), scripted servers for the cases the fake does not play, local D1, a fake clock and a random MASTER_KEY; no real mail host is reached and no mail is sent. No Cloudflare resource (TCP sockets need none), no environment variable (D-024: the servers and password come from the mailbox's credentials and the vault) and no BuildBase call (CR-009 not involved). Files outside the lists and judgment calls are in CR-044.
- Step 1 (client): no allowed package speaks SMTP or IMAP over Workers sockets, so the adapter has its own narrow clients, recorded as D-025 (default, pending review): `connection.ts` (one socket via `connect()` with `secureTransport` `on` or `starttls` only, CRLF lines and counted literals, STARTTLS upgrade, every wait bounded by the new MAIL_SERVER_TIMEOUT_SECONDS, added to CONSTANTS.md and the constants module), `smtp/session.ts` (greeting, EHLO, STARTTLS required on 587, AUTH PLAIN or LOGIN, MAIL/RCPT/DATA with dot-stuffing, QUIT; replies mapped onto the `mail.*` errors), `imap/session.ts` (greeting, LOGIN with quoted strings or literals, tagged commands with literals and continuations, untagged answers; NO/BAD/BYE and response codes mapped onto the `mail.*` errors), `imap/mailbox.ts` (LIST with SPECIAL-USE `\Sent`, EXAMINE, UID SEARCH, UID FETCH with BODY.PEEK, APPEND with APPENDUID), `imap/syntax.ts` (tokens, quoting, UID sets, INTERNALDATE).
- Step 2 (adapter): `packages/adapters/src/mail/smtp-imap/`: `manifest.ts` (id `smtp-imap`, kind `mailbox`, provider `smtp`, no settings, secret `password`, `allowedFor` cold, replies, notices), `adapter.ts` (`createSmtpImapAdapter`: `verify` signs in to IMAP and SMTP; `send` parses the OutgoingMail before any connection, renders it with the shared `renderMime`, submits it over SMTP to the To and Cc addresses, then APPENDs the same bytes to Sent marked `\Seen` and answers the copy's id (AC-F020-3); a copy that fails does not fail the send and `saveSentCopy` saves it later; `currentPosition`, `readChanges` and `resync` in `read.ts` over `cursor.ts`: the inbox and Sent above the last seen UID, oldest first, a UIDVALIDITY change answering `expired` and the resync re-reading the given threads by Message-ID with a fresh cursor (AC-F020-2)), `sync-plan.ts` (`imapSyncPlan`: poll every IMAP_POLL_SECONDS; scheduling the reads on the coordinator is T-031's, CR-044), `tester.ts` (`smtpImapTester`: signs in to IMAP then SMTP over TLS, reading and sending nothing, answering `ok`, `refused` or `unreachable` with the server). One line in `packages/adapters/src/registry.ts` installs it; `apps/api/src/http/routes/index.ts` registers the tester with T-023's `mailServerTesters` over Workers' `connect` (CR-041, CR-044), so SMTP and IMAP mailboxes connect after a real sign-in test.
- Contract: the adapter passes all 14 checks of the shared suite against the fake servers twice, with SMTP on 465 (TLS) and on 587 (STARTTLS) (`contract.test.ts`, harness `fixtures/smtp-imap-world.ts` over T-024's `mailHostControls`).
- Tests (`pnpm --filter @ce/adapters test`, 51 new): `contract.test.ts`: `AC-F020-4 verify: …` through `AC-F020-4 encrypted: …` and the same 14 as `AC-F020-4 <check> (587): …`; `adapter.test.ts`: `AC-F020-2 polls every IMAP_POLL_SECONDS above the last seen UID`, `AC-F020-2 reads only what came above the stored UID, and nothing when nothing did` (the `n:*` quirk), `AC-F020-2 reading leaves the person's mail unread`, `AC-F020-2 reads replies the person sent from their own mail app, as sent, oldest first`, `AC-F020-2 a UIDVALIDITY change expires the cursor; the resync re-reads the outreach threads only`, `AC-F020-2 a Sent folder renumbered alone also expires the cursor; a foreign cursor is expired`, `AC-F020-3 appends every sent message to Sent, marked read, with the bytes that were sent`, `AC-F020-3 a copy that could not be saved does not fail the send, and is saved again later`, `T-026 is installed in the API's adapter registry as the SMTP mailbox adapter`; `transport.test.ts`: `AC-F020-1 opens IMAP and SMTP on 465 with TLS from the first byte; never plaintext`, `AC-F020-1 on 587, upgrades with STARTTLS before signing in or sending`, `AC-F020-1 refuses a 587 server that does not offer STARTTLS, before any password or mail`, `AC-F020-1 never asks for an IMAP connection without TLS`, `T-026 signs in with AUTH LOGIN when that is all the server offers, after STARTTLS`, `T-026 a refused SMTP sign-in is mail.unauthorized, naming no password`, `T-026 maps SMTP's refusals: recipient rejected, slow down, service unavailable`, `T-026 an unknown host, or a server that never answers within the timeout, is mail.unavailable`, `T-026 a password IMAP cannot quote goes as a literal; OAuth credentials are refused`; `tester.test.ts`: `AC-F018-3 AC-F020-1 signs in to both servers over TLS and reads or sends nothing`, `AC-F018-3 a wrong password is refused at the server that refused it`, `AC-F018-3 a server that cannot be reached, or only without TLS, is unreachable`; `imap/syntax.test.ts`: `T-026 reads atoms, strings, lists, NIL, sections and literals`, `T-026 quotes, builds UID sets and reads INTERNALDATE with its zone`. Workers integration tests (`apps/api/src/features/mailboxes/smtp-adapter.test.ts`, T-023's harness): `AC-F018-3 the API installs the SMTP and IMAP adapter's tester`, `AC-F018-3 AC-F020-1 signs in to both fake servers over TLS before saving the mailbox`, `AC-F018-3 a password the fake IMAP server refuses saves nothing and names the server`. F-020 is completed: AC-F020-1 to AC-F020-4 each have tests by id (AC-F020-2's periodic timer is scheduled by T-031 from `imapSyncPlan`, CR-044); FEATURES.md ticks are left to a person.
- Browser: `apps/app/e2e/mailbox-connect.e2e.ts`'s first check now expects SMTP and IMAP to be connectable (its form opens; nothing is submitted, so no real server is asked) and Microsoft still unavailable (CR-044). `pnpm test:e2e`: @ce/app 19 passed, @ce/ui 16 passed, @ce/client 3 passed.
- Screenshots (`pnpm screenshots`, D-024): no screen's code changed, but Connect a mailbox now offers SMTP and IMAP, so `docs/screenshots/mailbox-connect/` `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` are re-rendered (Google and SMTP and IMAP connectable, Microsoft still unavailable, the demo's founder@example.com connected). The other screens' re-renders differed only in rendering and were not kept.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 74, @ce/adapters 118, @ce/app 68; Workers tests @ce/api 386, @ce/db 11, @ce/testing 3; budgets API 282 of 3072 KB, app initial JS 208 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: IMAP_POLL_SECONDS and the new MAIL_SERVER_TIMEOUT_SECONDS from `@ce/core/constants`; SMTP reply codes and unit conversions are named protocol facts. 04 pass: the OutgoingMail is parsed before anything is sent (`mail.rejected`); every server answer is checked before use (greetings, reply codes, tagged statuses, EXAMINE codes, SEARCH and FETCH items, APPENDUID; anything else is `mail.bad_response`); T-023 parses the tester's answer with zod. 05 pass: AppError codes `mail.*` only; the two caught failures (a Sent copy after the message left, a LOGOUT or QUIT to a server that already left) are documented outcomes, not swallowed errors. 06 pass: no logging added; no password in errors (tested). 07 pass (largest file 221 lines, `read.ts`; kebab-case). 08 pass. 09 pass (no dependency added, D-025).
- CL-ARCH: 01 pass (lint boundaries; apps/api imports `@ce/adapters/mail/smtp-imap`). 02 pass with CR-044: created under `packages/adapters/src/mail/smtp-imap/**`, edited the May edit files (`registry.ts`, DECISIONS.md) and always-editable files (CONSTANTS.md, constants `index.ts`, `docs/screenshots/**`, TASKS.md, CHANGE-REQUESTS.md); the rest is listed in CR-044. 03 pass: one `registerAdapter` line and the tester defined into T-023's `mailServerTesters`. 04 pass: every socket to a mail server is opened in `packages/adapters`; the API only passes Workers' `connect` in. 05 n/a (no D1 access in the adapter; the integration test goes through T-023's routes). 06 n/a (no state change here). 07 pass: the adapter only reads and sends when asked; scheduling is the coordinator's (T-031). 08 pass: only new exports, a new constant and a new adapter.
- CL-TEST: 01 pass (AC-F020-1 to AC-F020-4 named by tests). 02 pass: fake SMTP and IMAP servers from @ce/testing and scripted in-process servers, fake clock, no real host; the fakes refuse other hosts. 03 pass: the adapter passes the shared contract suite on 465 and on 587. 04: `packages/adapters/src/mail/smtp-imap` 95.0% lines; the Workers pool measures no coverage, the integration test exercises the registered tester. 05 pass (none skipped or weakened; the registry, harness and e2e expectations changed with the product, as strict as before, CR-044).
- CL-SEC: 01 n/a (no route added). 02 pass: the password reaches the adapter only through its credentials (T-023's vault entry); it is never in an error, a result or an outcome (tested), and is sent only after TLS is up. 03 n/a (no webhook). 04 pass: fetched mail is returned as raw bytes, never interpreted here; server text is parsed, never executed. 05 pass: nothing is stored here; reading never marks mail read, and what is kept is the sync's choice (T-031's outreach filter). 06 pass: only the mail hosts the mailbox's owner entered (the user's own provider, allowed), on the ports T-023 accepts, over TLS.
- Change requests: CR-044 raised (non-blocking).

### T-027 Pacing, ramp and bounce pause

**Status:** done

Kind: backend. Size: M. Features: F-021. Depends on: T-025, T-026. Completes: F-021.

Send-slot reservation in the coordinator with caps, ramp, spacing, catch-up alarms and bounce pause.

Steps:

1. reserveSlot() with constants from F-021.
2. Catch-up alarm every CATCHUP_SYNC_MINUTES.
3. Bounce-rate window and pause.

Creates: `apps/api/src/objects/mailbox-coordinator/pacing/**`

May edit: `apps/api/src/objects/mailbox-coordinator/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested in the Workers pool against local D1, a fake clock, recording queues, the coordinator harness's scripted token refresher and a recording catch-up sync; no provider host, no mail sent. No Cloudflare resource (the coordinator's namespace exists since T-022), no environment variable (D-024) and no BuildBase call (CR-009 not involved). Only files in the lists changed: `apps/api/src/objects/mailbox-coordinator/pacing/**` (new) and the coordinator's `index.ts`. Judgment calls and plan gaps are in CR-045.
- Step 1 (`reserveSlot`): `pacing/policy.ts` (DAILY_CAP_WARMED, RAMP_START_PER_DAY, RAMP_STEP_PER_DAY, SEND_SPACING_MIN_SECONDS, SEND_SPACING_MAX_SECONDS, BOUNCE_PAUSE_RATE as defaults; a caller's workspace values are parsed and checked, min not above max), `pacing/slots.ts` (pure: UTC days, the ramp's cap `min(start + step x day, warmed cap)`, a random gap in [min, max] from `crypto.getRandomValues`, the first slot now and each next one a gap after the last, never before now; a full day answers `daily_cap` with `retryAt` the next midnight; the same key keeps its slot; `release`), `pacing/state.ts` (kept under its own storage key beside the token state, so SMTP and IMAP mailboxes are paced too; keys and times only), `pacing/pacer.ts` (the storage side, one change at a time). The coordinator gains `reserveSlot` (refused `reconnect_needed`, `stopped` or `paused` first), `releaseSlot` and `pacing()`.
- Step 2 (catch-up): `pacing/catch-up.ts` (the `catchUpSyncs` registry T-031 defines its read into, run one at a time inside the coordinator with the mailbox's ids, the event runtime, a logger and `accessToken`; a failing sync is logged by code and kind and runs again next time) and `pacing/alarm.ts` (the one alarm is the earlier of the next token refresh, now kept as `refresh_at`, and the next catch-up every CATCHUP_SYNC_MINUTES; none while Reconnect needed or stopped). `track` starts the catch-up for OAuth mailboxes; `startSync` for mailboxes without tokens; `stop` ends slots and catch-ups too. T-022's tests pass unchanged (`nextRefreshAt` still answers the refresh time; an alarm that finds nothing due refreshes as before).
- Step 3 (bounce pause): `pacing/bounces.ts` (pure: bounces over sends whose slot time came, in the last BOUNCE_PAUSE_WINDOW_DAYS and since the last resume; above BOUNCE_PAUSE_RATE pauses once; a bounce counted once per key; late bounces of earlier sends ignored) and `pacing/transitions.ts` (`mailbox.paused` reason `bounce_rate` and `mailbox.resumed` reason `manual`, both already registered by T-022, committed to the workspace's outbox and dispatched). The coordinator gains `recordBounce` (the inbound sync's, T-031) and `resumeSends` (the mailbox screens', T-040). The owner's notification is the `mailbox.paused` event, which T-038 turns into a BuildBase notification (CR-045).
- Tests (Workers pool, 24 new): `pacing/slots.test.ts`: `AC-F021-2 the ramp starts at RAMP_START_PER_DAY, adds RAMP_STEP_PER_DAY a day and stops at the warmed cap`, `AC-F021-2 spacing is random between SEND_SPACING_MIN_SECONDS and SEND_SPACING_MAX_SECONDS`, `AC-F021-2 the first slot is now; each next one a random gap after the last, never before now`, `AC-F021-2 a day holds no more slots than its cap; the next day allows one ramp step more`, `AC-F021-2 a slot pushed past midnight by the spacing counts on that next day`, `AC-F021-2 the same send keeps its slot; a released slot is free again`, `AC-F021-2 a paused or stopped mailbox gets no slot`, `T-027 a workspace's own sending values replace the constants; a contradictory one is refused`; `pacing/bounces.test.ts`: `AC-F021-3 a bounce rate above BOUNCE_PAUSE_RATE pauses the mailbox, once`, `AC-F021-3 a rate at BOUNCE_PAUSE_RATE exactly does not pause`, `AC-F021-3 only the last BOUNCE_PAUSE_WINDOW_DAYS count`, `AC-F021-3 the same bounce reported twice counts once; no send yet means no rate`, `AC-F021-3 resuming starts the window over; late bounces of earlier sends do not count`; `pacing/coordinator.test.ts` (Durable Object with local D1): `AC-F021-2 the first slot is now, each next one a random SEND_SPACING gap later, up to the ramp's first-day cap`, `AC-F021-2 a retried send keeps its slot; a released slot is given back`, `AC-F021-2 a workspace's own daily cap is respected`, `AC-F021-1 AC-F021-2 no slot while the mailbox needs reconnecting, or once the coordinator is stopped`, `T-027 a mailbox's coordinator refuses another workspace's slot`, `AC-F021-3 bounces above BOUNCE_PAUSE_RATE pause the mailbox and commit mailbox.paused for its owner, once`, `AC-F021-3 a person resumes the mailbox: mailbox.resumed, slots again, and the bounce window starts over`; `pacing/catch-up.test.ts`: `AC-F021-4 a connected mailbox's alarm runs the catch-up every CATCHUP_SYNC_MINUTES, between token refreshes`, `AC-F021-4 a mailbox without tokens (SMTP and IMAP) gets the catch-up too, from startSync`, `AC-F021-4 a failing catch-up is logged by code and the next one stays scheduled`, `AC-F021-4 no catch-up while the mailbox needs reconnecting or once stopped; reconnecting brings it back`. F-021 is completed: AC-F021-1 (T-022) to AC-F021-4 each have tests by id; reading the provider at a catch-up is T-031's sync and the notification is T-038's (CR-045); FEATURES.md ticks are left to a person.
- Browser and screenshots: none; no screen changed (backend task).
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 74, @ce/adapters 118, @ce/app 68; Workers tests @ce/api 410, @ce/db 11, @ce/testing 3; budgets API 287 of 3072 KB, app initial JS 208 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: every cap, step, gap, rate, window and interval from `@ce/core/constants`; only unit conversions (MS_PER_DAY, MS_PER_MINUTE) are named literals. 04 pass: every coordinator input (`reserveSlot`, `releaseSlot`, `recordBounce`, `resumeSends`, `startSync`, a policy) and the stored pacing state are parsed with zod. 05 pass: AppError only (`validation.invalid_input`, `resource.conflict`); a failing catch-up sync is a documented outcome (logged, retried at the next catch-up), not swallowed. 06 pass: core logger; logs carry the mailbox id, codes and kinds only. 07 pass (largest file `index.ts` 299 lines; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass: created under `pacing/**`, edited only `index.ts` (May edit) and always-editable TASKS.md and CHANGE-REQUESTS.md. 03 pass: T-031 joins through the `catchUpSyncs` registry; no other feature edited. 04 n/a (no provider call; the catch-up's reads are T-031's through the adapters). 05 pass: D1 only through `forWorkspace` units of work. 06 pass: the pause and resume commit their events in the same batch. 07 pass: per-mailbox pacing and the catch-up live in the MailboxCoordinator and wait on its alarm, never on a timer. 08 pass: only new methods, exports and storage keys; no event or endpoint changed.
- CL-TEST: 01 pass (AC-F021-2, AC-F021-3, AC-F021-4 named by tests; AC-F021-1 by T-022's). 02 pass: fake clock, local D1, recording queues, scripted refresher, recording sync and scripted randomness in the pure tests; the Durable Object tests assert the random gap's bounds. 03 n/a (no adapter). 04: the Workers pool measures no coverage; every module of `pacing/` is exercised by its tests. 05 pass (none skipped or weakened; T-022's tests unchanged).
- CL-SEC: 01 n/a (no route added). 02 pass: no secret handled; the catch-up gets tokens only through `accessToken`. 03 n/a (no webhook). 04 n/a (no untrusted content read). 05 pass: nothing from mail is stored; the pacing state keeps send keys and times only. 06 pass: no outside call.
- Change requests: CR-045 raised (non-blocking).

### T-028 Sending domains and DNS checks

**Status:** done

Kind: fullstack. Size: M. Features: F-022. Depends on: T-023.

Domains, DNS-over-HTTPS checks, daily recheck, main-domain block, optional Cloudflare DNS writes.

Steps:

1. sending_domains schema and routes.
2. Resolver interface with a fake for tests.
3. Domains table on the Mailboxes screen.

Creates: `apps/api/src/features/domains/**`, `packages/db/src/schema/domains.ts`, `apps/app/src/routes/mailboxes/domains/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/cron/index.ts`, `packages/core/src/events/catalog.ts`; and the files listed in CR-046 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1, a fake clock, a fake DNS-over-HTTPS resolver and a fake Cloudflare API (`apps/api/src/features/domains/fixtures/`), and in Chromium against the real API Worker with a fake resolver on localhost (`apps/app/e2e/fake-dns.ts`, set as the instance's `dns_resolver`); no real resolver, Cloudflare API or mail host is asked. No Cloudflare resource created (the D1 migration applies on deploy), no environment variable (D-024: the main domain and the resolver are settings, the Cloudflare token is in the vault), no BuildBase call (CR-009 not involved). Files outside the lists, judgment calls and plan gaps are in CR-046.
- Step 1 (schema and routes): `packages/db/src/schema/domains.ts` (`sending_domains`: domain, DKIM selector, status `pending`/`passing`/`failing`, the last checks per record, checked and failing-since times; `sending_domain_rechecks`, instance-scoped, when each domain is next checked) and migration `0005_sending_domains.sql` (generated, locked). Routes at `/v1/domains` (`http/`): `GET /` (`settings.read`: domains with each record's result and the record to add, the mailboxes' domains not added yet, the main domain, the Cloudflare connection), `POST /` (add, checked at once), `PATCH /{id}` (DKIM selector, checked again), `POST /{id}/check` (on demand), `DELETE /{id}`, `POST /{id}/records` (SPF and DMARC through Cloudflare), `PUT`/`DELETE /cloudflare-token` (recent sign-in), all `settings.update` for changes. Settings sections `sending_domains` (workspace: `mainDomain`) and `dns_resolver` (instance: the DoH URL, https or localhost http). `domain.checked` and `domain.failed` v1 (topic `send`) registered; the daily recheck is the `domain_recheck` job of the every-minute Cron Trigger (up to DOMAIN_CHECKS_PER_SWEEP due domains a run). `sendingAllowed` is the gate T-030 and T-039 call: no send until all four records pass (AC-F022-1), paused while failing (AC-F022-2), no cold email from the main domain or past MAX_MAILBOXES_PER_DOMAIN mailboxes (AC-F022-3). New constants SENDING_DOMAINS_MAX, DOMAIN_RECHECK_HOURS, DOMAIN_CHECKS_PER_SWEEP, DNS_LOOKUP_TIMEOUT_SECONDS. `openapi.json` and `@ce/client` regenerated (additions only).
- Step 2 (resolver): the port `dns/resolver.ts`, the DoH JSON client `dns/doh.ts` (Cloudflare's resolver by default; NXDOMAIN is no records, any other failure `failed`), the pure checks `dns/checks.ts`, and the fakes in `fixtures/fake-dns.ts` and `fixtures/fake-cloudflare.ts` (whose writes the fake resolver then answers).
- Step 3 (screen): `apps/app/src/routes/mailboxes/domains/**` at `/mailboxes/domains` (design/screens/Mailboxes.dc.html, Sending domains): add a domain (typed or a mailbox's), the table of MX, SPF, DKIM and DMARC results and status with Check now and Remove, What to fix with the exact record to copy (and Write with Cloudflare), the main domain notice and form, and the Cloudflare token. Demo seed: the `sending_domains` writer stores the demo mailbox's domain failing DMARC.
- Tests (Workers pool, 21 new): `dns` checks (`checks.test.ts`): `AC-F022-1 a domain passes only when MX, SPF, DKIM and DMARC all pass`, `AC-F022-1 names each record that is missing or invalid`, `AC-F022-1 DKIM is looked for at the selectors of the domain's providers, or the one named`, `T-028 a resolver that fails leaves the check inconclusive, never passing`, `T-028 DoH TXT strings are joined, and a name that does not exist has no records`, `T-028 only host names with two labels or more are domains`; API (`domains.test.ts`): `AC-F022-1 a domain cannot send until MX, SPF, DKIM and DMARC all pass`, `AC-F022-2 checks run on add and on demand; a failure pauses the domain's mailboxes and names them for their owners`, `T-028 lists the workspace's domains, suggests its mailboxes' domains, and keeps workspaces apart`, `T-028 refuses what is not a domain, a domain added twice, and members without the permission`, `T-028 names the DKIM selector to check, and removing a domain takes it off the schedule`; `gate.test.ts`: `AC-F022-3 the workspace's main domain is blocked for cold campaigns; replies still go`, `T-028 only the first MAX_MAILBOXES_PER_DOMAIN mailboxes of a domain send cold email`, `T-028 the DNS resolver is an instance setting: https, or http only on this machine`; `recheck.test.ts`: `AC-F022-2 checks every domain again after DOMAIN_RECHECK_HOURS, as `system`, and pauses one that breaks`, `AC-F022-2 checks at most DOMAIN_CHECKS_PER_SWEEP domains a run; the rest wait for the next`, `T-028 a failed lookup keeps the domain's status; an archived workspace's domains leave the schedule`, `AC-F022-2 the every-minute Cron Trigger runs the recheck`; `cloudflare.test.ts`: `AC-F022-4 with a Cloudflare token, the missing SPF and DMARC records are written and the domain checked again`, `AC-F022-4 the token is tested before it is saved, kept in the vault, and never answered back`, `AC-F022-4 only missing records are written, never doubled; without a token, a zone or a known SPF nothing is`. App (jsdom, `apps/app/test/sending-domains.test.tsx`): `AC-F022-1 shows each record's result, and the exact record to add for a failing domain` (with axe), `AC-F022-2 adds a domain (typed, or a mailbox's), and checks one now`, `AC-F022-3 names the main domain, which is then blocked for cold campaigns`, `AC-F022-4 saves a Cloudflare token, then writes the missing record with it`, `CL-UI-04 shows loading, the empty state, and a problem when the domains cannot load`. Seed: `T-028 seeds the demo mailbox's sending domain, failing its DMARC check, due for its daily recheck`. Every criterion of F-022 (AC-F022-1 to AC-F022-4) has tests by id; F-022 is completed by T-040, and FEATURES.md ticks are left to a person.
- Browser (`apps/app/e2e/sending-domains.e2e.ts`, Chromium): `AC-F022-1 AC-F022-2 shows the missing record, adds a domain checked at once, and Check now clears the pause`, `AC-F022-3 names the main domain, shown as blocked for cold campaigns`, `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`. `pnpm test:e2e` green (app 22, ui 16, client 3).
- Screenshots (`pnpm screenshots`, D-024): `docs/screenshots/sending-domains/375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` (the demo's domain failing DMARC, with the record to add) and `configured-375-light.png`, `configured-375-dark.png`, `configured-1280-light.png`, `configured-1280-dark.png` (an outreach domain passing, the main domain named and shown as replies only); the other screens were saved again (only pixel-level differences, such as dates).
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 75, @ce/adapters 118, @ce/app 73; Workers tests @ce/api 431, @ce/db 11, @ce/testing 3; budgets API 299 of 3072 KB, app initial JS 210 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: caps, intervals, limits and timeouts from `@ce/core/constants` (four new ones in CONSTANTS.md and the module together); only protocol numbers (DNS type and response codes, RFC 1035 lengths, Cloudflare's automatic TTL) and unit conversions are named literals. 04 pass: request bodies, params, settings values, DoH answers, Cloudflare answers and stored checks are zod-parsed. 05 pass: AppError codes `domain.*`; a failed lookup is a documented outcome (`lookup_failed`, inconclusive), a failed recheck is logged by code and rescheduled. 06 pass: core logger; logs carry ids, outcomes and codes, never the token. 07 pass (largest file 300 lines is the existing catalog, the feature's largest under 210; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-046: created under the three Creates paths, edited the four May edit files, plus the files CR-046 item (1) names. 03 pass: wired through the route, settings, cron, schema and event catalog registries; mailboxes are read, not edited. 04 deviation recorded in CR-046 item (2): the DoH and Cloudflare clients live in the feature folder, as T-028's lists require, behind a port and a replaceable `fetch`. 05 pass: D1 only through `forWorkspace`/`forInstance`; EXPLAIN QUERY PLAN: the list uses `sending_domains_workspace_domain`, the gate's lookup the same index, the recheck job `sending_domain_rechecks_workspace_due`. 06 pass: each check's row, schedule and events commit in one batch. 07 pass: no per-mailbox work; the recheck waits on the Cron Trigger, never a timer. 08 pass: only additions to `openapi.json`, the client and the catalog.
- CL-DATA: 01 pass (new migration and lock only). 02 pass: both tables have workspace_id, created_at, updated_at and an index starting with workspace_id (migrations test). 03 pass (query plans above; lists bounded by SENDING_DOMAINS_MAX, mailboxes by MAILBOXES_MAX). 04 pass (`dom_` ids). 05 pass: only record names and public DNS values are stored; DKIM keys are not kept.
- CL-SEC: 01 pass: every route names `settings.read` or `settings.update`; the token routes need a recent sign-in (route registry and permissions tests). 02 pass: the Cloudflare token is in the workspace vault (`domains.cloudflare_token`), answered only masked, never in rows, events, audit or logs (tested). 03 n/a (no inbound webhook). 04 pass: DNS answers are data, matched by fixed patterns and shown escaped by React. 05 pass: no mail content is read or stored. 06 pass: outside calls only to Cloudflare's resolver and API (an allowed service), or the DoH endpoint an instance admin sets.
- CL-TEST: 01 pass (AC-F022-1 to AC-F022-4 named by tests). 02 pass: fake resolver, fake Cloudflare, fake clock, local D1; no real host (asserted by the fakes' host lists). 03 n/a (no mail adapter). 04: the Workers pool measures no coverage; every module of the feature is exercised by its tests; @ce/app's unit coverage threshold passes. 05 pass (none skipped; changed tests as strict as before).
- CL-UI: 01 pass (lint design-token rule; only @ce/ui components and existing app classes). 02 pass (no Letter typography or marker). 03 pass: sentence case, buttons name their action, problems say what to do. 04 pass: loading, empty and error states (component test). 05 pass: axe in jsdom and in Chromium at 375 and 1280 px in both themes; every control labelled. 06 pass: e2e and screenshots at 375 and 1280 px, light and dark, no sideways scroll. 07 pass (strings in en.json; lint). 08 pass (data only through `@ce/client` hooks).
- Change requests: CR-046 raised (non-blocking).

### T-029 Suppression and unsubscribe

**Status:** done

Kind: backend. Size: M. Features: F-023. Depends on: T-020. Completes: F-023.

Account-wide suppression, RFC 8058 headers, POST-only unsubscribe with a GET confirmation page, hashed retention.

Steps:

1. suppressions schema; check API used by the send path.
2. GET/POST /u/{token} with signed tokens.
3. Mailto unsubscribe recognised in triage later.

Creates: `apps/api/src/features/suppression/**`, `packages/db/src/schema/suppression.ts`, `apps/api/src/http/routes/unsubscribe/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/events/handlers/index.ts`; and the files listed in CR-048 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested in the Workers pool against local D1 with a random MASTER_KEY and a fake clock, and in Chromium against the real API Worker after first-run setup, with links signed by the stack's fake MASTER_KEY (`apps/app/e2e/unsubscribe-link.ts`); no mail is sent and no provider host is asked. No Cloudflare resource created (the D1 migration applies on deploy), no environment variable (D-024: the token key is derived from MASTER_KEY), no BuildBase call (CR-009 not involved). Files outside the lists, judgment calls and plan gaps are in CR-048.
- Step 1 (schema and check API): `packages/db/src/schema/suppression.ts` (`suppressions`, instance-scoped so it holds in every workspace: the address's SHA-256 hash as primary key, the first reason `unsubscribed`/`bounced`/`deleted`/`manual`, the source workspace and time; never the address) and migration `0006_suppressions.sql` (generated, locked). `features/suppression/`: `address.ts` (trim, lower case, SHA-256), `check.ts` (`isSuppressed`, `assertNotSuppressed` refusing `suppression.suppressed`, `suppressionOf`), `suppress.ts` (`suppress`/`suppressAddress`: the instance row, `contact.suppressed` and, when the recipient asked, `unsubscribe.received` in one batch under the source workspace; an address already on the list changes nothing; a concurrent duplicate is caught as a conflict), `headers.ts` (`unsubscribeHeaders`: `List-Unsubscribe: <https://<host>/u/{token}>, <mailto:<mailbox>?subject=unsubscribe>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, for T-030; T-060 picks the tracking host here). Events `unsubscribe.received` and `contact.suppressed` v1 (topic `send`, hashes and ids only) in `packages/core/src/events/suppression-catalog.ts`, spread into the catalog. New constant UNSUBSCRIBE_TOKEN_MAX_CHARACTERS.
- Step 2 (`/u/{token}`): `features/suppression/token.ts` signs `1.<workspace>.<hash>.<message or ->.<signature>` with HMAC-SHA256 under an HKDF key from MASTER_KEY; only the exact signed spelling verifies. `apps/api/src/http/routes/unsubscribe/` registers `GET /u/{token}` (the confirm page; never suppresses, so scanners, prefetchers and HEAD change nothing) and `POST /u/{token}` (RFC 8058 one click, or the page's button with `confirm=page`; suppresses at once), both `public` and left out of `openapi.json` like the OAuth callback (`openapi.json` and `@ce/client` unchanged). The pages are self-contained HTML in the design system's tokens, light or dark from the reader's system, with `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and a CSP allowing no script and no outside request; a token that is not ours answers 404 "This unsubscribe link does not work" and suppresses nothing.
- Step 3 (mailto): the mailto form is in every List-Unsubscribe header; `isMailtoUnsubscribe(subject)` and `suppressAddress(..., unsubscribe: { source: "reply" })` are ready for triage (T-033, CR-048).
- Tests (Workers pool, 12 new): `features/suppression/headers.test.ts`: `AC-F023-1 every cold email carries List-Unsubscribe (https and mailto) and List-Unsubscribe-Post`, `AC-F023-1 the link's token verifies and names the workspace, the address hash and the message`, `T-029 a token changed in any way, or signed under another MASTER_KEY, is refused`, `T-029 signing needs MASTER_KEY: missing or malformed is refused by code`, `T-029 addresses are compared trimmed and lower case; the mailto reply is recognised`; `features/suppression/unsubscribe.test.ts`: `AC-F023-2 GET only shows a page with a confirm button; scanners and HEAD never suppress`, `AC-F023-2 a one-click POST suppresses immediately and records who asked`, `AC-F023-2 the confirm page's button suppresses; asking again changes nothing`, `AC-F023-2 a link that is not ours shows that it does not work and suppresses nothing`, `AC-F023-3 a suppressed address blocks future sends from every workspace`, `AC-F023-3 contact.suppressed, the event that stops every enrolment, is emitted once per address`, `AC-F023-4 deleting a person keeps only a hash on the suppression list, which still blocks them`. F-023 is completed as far as this task reaches: AC-F023-1 to AC-F023-4 each have tests by id; stopping enrolments on `contact.suppressed` is T-039's and adding the headers to sends is T-030's (CR-048); FEATURES.md ticks are left to a person.
- Browser (`apps/app/e2e/unsubscribe.e2e.ts`, Chromium, F-023's "Playwright confirm page; scanner GET never suppresses"): `AC-F023-2 opening the link only asks; the confirm button unsubscribes`, `AC-F023-2 a mail client's one-click POST unsubscribes; a link that is not ours does nothing`, `CL-UI-05 CL-UI-06 the pages pass axe in both themes at 375 and 1280 px, without sideways scroll` (rows read from local D1 with `wrangler d1 execute`). `pnpm test:e2e` green (app 25, ui 16, client 3).
- Screenshots (`pnpm screenshots`, D-024): `docs/screenshots/unsubscribe/375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` (the confirm page), `unsubscribed-375-light.png`, `unsubscribed-375-dark.png`, `unsubscribed-1280-light.png`, `unsubscribed-1280-dark.png`, `invalid-375-light.png`, `invalid-375-dark.png`, `invalid-1280-light.png`, `invalid-1280-dark.png`; the other screens were saved again (pixel-level differences only).
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 61, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 75, @ce/adapters 118, @ce/app 73; Workers tests @ce/api 443, @ce/db 11, @ce/testing 3; budgets API 304 of 3072 KB, app initial JS 210 of 250 KB). One earlier run timed out in @ce/db's `raw-client-lint.test.js` (ESLint's cold start over 5 s under load); it passes alone and in the next full run.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the token length limit is UNSUBSCRIBE_TOKEN_MAX_CHARACTERS (CONSTANTS.md and the module together); only protocol values (HKDF/HMAC sizes, HTTP statuses) are named literals. 04 pass: the token's parts, ids and hash are parsed with zod; the POST body is read only as a form and never trusted; stored rows go through the scoped repository. 05 pass: AppError only (`suppression.suppressed`, the vault's MASTER_KEY codes); a duplicate suppression is a documented outcome (`already_suppressed`), not swallowed. 06 pass: core logger; logs carry the workspace id, reason, source and outcome, never the token, address or hash (the token's absence is tested). 07 pass (largest new source file 138 lines, test 206; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-048: created under the three Creates paths and edited the May edit files `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts` and `packages/core/src/events/catalog.ts`, plus always-editable files and those CR-048 item (1) names; `apps/api/src/events/handlers/index.ts` was not needed. 03 pass: wired through the route, schema and event catalog registries. 04 n/a (no provider call). 05 pass: D1 only through `forInstance`/`forWorkspace`; EXPLAIN QUERY PLAN of the check: `SEARCH suppressions USING INDEX sqlite_autoindex_suppressions_1 (address_hash=?)`. 06 pass: the row and its events commit in one batch. 07 n/a (no per-mailbox work). 08 pass: only additions (events, constant, table, routes); `openapi.json` unchanged.
- CL-TEST: 01 pass (AC-F023-1 to AC-F023-4 named by tests). 02 pass: random fake MASTER_KEY, fake clock, local D1, no mail or provider host. 03 n/a (no adapter). 04: the Workers pool measures no coverage; every module of `features/suppression/` and `routes/unsubscribe/` is exercised by its tests. 05 pass (none skipped; the two @ce/db tests changed only to name the new table and migration).
- CL-SEC: 01 pass: both routes declare `public` (the signed token stands for the recipient); nothing sensitive needs a sign-in. 02 pass: the token key is derived from MASTER_KEY in memory, never stored, logged or answered; nothing secret in code or tests. 03 pass: the token's HMAC is verified before anything is read or written; a replayed POST changes nothing (idempotent). 04 pass: the pages hold fixed text only, nothing from the request, under a CSP with no script. 05 pass: no mail content is read; only the address hash is kept. 06 pass: no outside call; the pages load nothing from elsewhere.
- CL-DATA: 01 pass (new migration and lock only). 02 pass: `suppressions` has workspace_id, created_at, updated_at and `suppressions_workspace_suppressed` starting with workspace_id (migrations test). 03 pass (the check is a primary-key lookup, above; no list view yet). 04 pass: no new id kind; the natural key is the address hash. 05 pass: no large content; nothing to R2.
- Change requests: CR-048 raised (non-blocking).

### T-030 Send interface, templates and signatures

**Status:** done

Kind: backend. Size: M. Features: F-024. Depends on: T-027, T-029. Completes: F-024.

OutboundMessage, the single send function, template renderer with slots, signatures and the content lint.

Steps:

1. send() reserving a slot, checking suppression, rendering, calling the adapter with an idempotency key, storing the message.
2. Template and signature schemas.
3. Lint rules from constants.

Creates: `apps/api/src/features/send/**`, `packages/core/src/templates/**`, `packages/db/src/schema/messages.ts`

May edit: `packages/db/src/schema/index.ts`, `packages/core/src/events/catalog.ts`; and the files listed in CR-049 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, R2 and the mailbox's MailboxCoordinator with a fake clock and a random MASTER_KEY, with the fake SMTP and IMAP servers and the fake Gmail from `@ce/testing` in place of the network (`features/send/network.ts`, replaced by the harness `features/send/fixtures/send.ts`); no real mail is sent and no provider host is reached. No Cloudflare resource created (the D1 migration applies on deploy; R2 `BLOBS` already bound), no environment variable (D-024: the unsubscribe origin is given by the caller, MASTER_KEY signs the link), no BuildBase call (CR-009 not involved), no screen (backend task; no screenshots). Files outside the lists, judgment calls and plan gaps are in CR-049.
- Step 1 (send): `apps/api/src/features/send/`: `send(context, OutboundMessage)` (`send.ts`) answers `sent`, `already_sent`, `in_progress`, `blocked`, `deferred` or `failed`. It finds an earlier message by idempotency key (AC-F024-1); runs `usableMailbox`, `sendingAllowed` (CR-041, CR-046) and `assertNotSuppressed` for every recipient (CR-048) (`checks.ts`); renders the template and lints a first email (`compose.ts`); reserves the slot with the coordinator's `reserveSlot` under the workspace's pacing values and `releaseSlot`s it after a provider failure (CR-045); claims the row (`store.ts`: unique `(workspace_id, idempotency_key)`, conditional retry of a `failed` row) with `send.requested`; opens the mailbox's adapter from the registry (`mailbox-adapter.ts`: Gmail's access token from the coordinator, refreshed once on `mail.unauthorized`; SMTP servers from `mailbox_credentials` and the password from the vault); sends with the message's own Message-ID `<msg_...@domain>`, adding `unsubscribeHeaders` (List-Unsubscribe https and mailto, List-Unsubscribe-Post One-Click) to every cold email; retries `saveSentCopy` when the receipt has no Sent copy (CR-044, `deliver.ts`); stores the raw message in R2 at `raw/<workspace>/<message>.eml` and the row `sent` with `message.sent`. Events `send.requested`, `send.blocked`, `message.sent`, `send.failed` v1 (topic `send`) in `packages/core/src/events/send-catalog.ts`. Workspace settings section `sending` (pacing values and the lint's limits, bounded by the instance's) registered in the route registry (CR-045). `sendContextFor(env, { baseUrl })` builds the context for callers.
- Step 2 (schemas): `packages/db/src/schema/messages.ts` (`messages`, `templates`, `signatures`) and migration `0007_messages.sql` (generated, locked); id prefixes `tpl_` and `sig_`. `packages/core/src/templates/`: slot syntax `{{name}}`, `{{name?}}`, `{{ai:name}}`, `{{ai:name?}}` (`syntax.ts`), `renderTemplate` (`render.ts`, `template.slot_empty` names every empty required slot), signatures below an RFC 3676 `-- ` line (`signature.ts`), the stored template schema (`schemas.ts`). `features/send/library.ts`: create, update and find templates; set signatures and resolve the member's on the mailbox, else the mailbox's, else the member's.
- Step 3 (lint): `lintFirstEmail`/`assertFirstEmailLint` (`packages/core/src/templates/lint.ts`) with FIRST_EMAIL_MAX_WORDS and FIRST_EMAIL_MAX_LINKS by default, or the workspace's `sending` values. New constants SEND_RECIPIENTS_MAX, TEMPLATE_MAX_CHARACTERS, SIGNATURE_MAX_CHARACTERS.
- Unit tests (`packages/core/src/templates/`, 12): `render.test.ts`: `AC-F024-2 renders data and AI slots from their values`, `AC-F024-2 fails when a required slot is empty, naming every empty slot`, `AC-F024-2 an optional slot without a value renders as nothing`, `AC-F024-2 the subject stays on one line whatever its values hold`, `T-030 a malformed slot makes the template invalid, saying where`, `T-030 lists a template's slots once each; required anywhere means required`; `lint.test.ts`: `AC-F024-3 passes at FIRST_EMAIL_MAX_WORDS words and fails one word above`, `AC-F024-3 fails above FIRST_EMAIL_MAX_LINKS links`, `AC-F024-3 a workspace's own limits apply, and a failure names what to fix`, `T-030 counts words with letters or digits, not punctuation or spacing`, `T-030 the signature goes below the body after the -- separator, and can be told apart`, `T-030 a stored template must have readable slots, a one-line subject and a body`.
- Workers tests (`apps/api/src/features/send/`, 25): `send.test.ts`: `AC-F024-1 every send carries an idempotency key; sending it again answers the message already sent`, `AC-F024-1 a retry after a provider failure sends the same message once, with the same Message-ID`, `AC-F024-1 two sends of one key at the same moment reach the provider once`, `AC-F024-4 the sent message is stored raw in R2 and as a row with its Message-ID, and left in Sent`, `AC-F024-4 a Sent copy that could not be saved is tried once more with saveSentCopy`, `AC-F024-4 Gmail: a reply goes in the thread of the first email and both are stored with Gmail's ids`, `T-030 Gmail: a token the provider refuses is refreshed by the coordinator and the send tried once more`, `AC-F023-1 every cold email carries List-Unsubscribe (https and mailto) and One-Click, signed for its recipient`, `CL-EVENT-04 the request's correlation and causation ids are on every event`, `CL-SEC-02 no address, subject or body reaches a log line or an event`; `checks.test.ts`: `T-030 a mailbox that is not usable blocks the send (archived workspace)`, `AC-F022-1 AC-F022-2 a domain not added, or failing its checks, blocks every send from it`, `AC-F022-3 cold email is never sent from the main domain`, `AC-F023-3 a suppressed recipient is never sent to, from any workspace`, `AC-F024-2 a required slot left empty blocks the send, naming the slot`, `AC-F024-3 a first email over FIRST_EMAIL_MAX_WORDS words or with a link is blocked; a follow-up is not linted`, `AC-F024-3 the workspace's own lint limits apply, from its sending settings`, `AC-F021-2 the next send waits for its slot, then goes under the same key`, `AC-F021-3 a mailbox paused by its bounce rate blocks sends until it is resumed`; `library.test.ts`: `AC-F024-2 a stored template renders with the message's values, and the row names it`, `T-030 a template is saved only with readable slots, and only in its own workspace`, `T-030 the member's signature on that mailbox wins, then the mailbox's, then the member's own`, `T-030 the signature goes below the body after the -- line, and can be left off`; `events.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers send.requested, send.blocked, message.sent and send.failed with strict id-only payloads`, `CL-EVENT-01 every block reason the send interface answers is one send.blocked accepts`. Every criterion of F-024 (AC-F024-1 to AC-F024-4) has tests by id; FEATURES.md ticks are left to a person.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 73, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 75, @ce/adapters 118, @ce/app 73; Workers tests @ce/api 468, @ce/db 11, @ce/testing 3; budgets API 309 of 3072 KB, app initial JS 210 of 250 KB). One earlier run timed out in @ce/db's `raw-client-lint.test.js` (ESLint's cold start over 5 s, as T-029 saw); the next full run passed. `openapi.json` regenerated: unchanged (no route). `pnpm test:e2e` not run: no UI changed.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: limits from `@ce/core/constants` (three new ones in CONSTANTS.md and the module together); the STARTTLS port is a named protocol fact. 04 pass: the OutboundMessage, slot values, stored templates and signatures, settings values and the adapter's receipt are zod-parsed. 05 pass: AppError codes `send.*` and `template.*`; refusals are documented outcomes, provider failures recorded by code, a failed R2 put or Sent copy logged by code. 06 pass: core logger; logs carry ids, codes and outcomes, never an address, subject or body (tested). 07 pass (largest new file 249 lines, `send.ts`; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-049: created under the three Creates paths, edited the May edit files `packages/db/src/schema/index.ts` and `packages/core/src/events/catalog.ts`, plus always-editable files and those CR-049 item (1) names. 03 pass: the settings section through the settings registry, the schema through the schema index, events through the catalog; other features are called through their exports, not edited. 04 pass: providers are reached only through `@ce/adapters`' registry. 05 pass: D1 only through `forWorkspace`/`forInstance`; the key lookup uses `messages_workspace_idempotency`, signatures `signatures_workspace_owner`, templates their primary key. 06 pass: each claim, outcome and block commits with its event in one batch. 07 pass: slots and tokens go through the mailbox's coordinator; a later slot is a `deferred` answer, never a timer. 08 pass: only additions.
- CL-TEST: 01 pass (AC-F024-1 to AC-F024-4 named by tests). 02 pass: fake SMTP and IMAP, fake Gmail, scripted token refresher, fake clock, local D1 and R2. 03 n/a (no new adapter). 04: @ce/core's 90% line threshold passes; the Workers pool measures no coverage, every module of `features/send/` is exercised by its tests. 05 pass (none skipped; the db tests changed only to name the new tables and migration, and the ids test the new prefixes).
- CL-SEC: 01 n/a (no route; the settings section uses the settings routes' permissions). 02 pass: passwords and tokens only from the vault and coordinator, never stored, logged or answered; MASTER_KEY signs links in memory. 03 n/a (no inbound webhook). 04 pass: slot values are inserted as plain text; header values cannot carry line breaks (schema). 05 pass: only outgoing mail is stored; rows keep headers, the body only in R2. 06 pass: outside calls only to the mailbox's own provider through its adapter.
- CL-DATA: 01 pass (new migration and lock only). 02 pass: the three tables have workspace_id, created_at, updated_at and an index starting with workspace_id (migrations test). 03 pass (lookups above; no list view yet). 04 pass (`msg_`, `tpl_`, `sig_`). 05 pass: raw messages in R2 under `raw/<workspace>/<message>.eml`, never in D1.
- CL-EVENT: 01 pass (four types at version 1, strict schemas; tested). 02 pass (noun.past_tense_verb; ids, idempotency key, codes). 03 n/a (no handler). 04 pass (tested). 05 n/a (no payload changed).
- Change requests: CR-049 raised (non-blocking).

### T-031 Inbound sync and threading

**Status:** done

Kind: backend. Size: L. Features: F-025. Depends on: T-030.

Read changes, apply the outreach filter, store raw in R2, parse, match threads, link contacts, detect bounces.

Steps:

1. Handlers for mail.notification_received and the catch-up.
2. postal-mime parsing; thread matcher with the three rules.
3. MIME fixture set including forwards, CCs and bounces.

Creates: `apps/api/src/features/inbound/**`, `packages/db/src/schema/threads.ts`, `packages/testing/src/fixtures/mime/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/events/queues.ts`, `packages/testing/src/seed/demo/writers.ts`; and the files listed in CR-050 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested in the Workers pool against local D1 and R2, the mailboxes' MailboxCoordinators, a fake clock and a random MASTER_KEY, with the fake Gmail and the fake SMTP and IMAP servers from `@ce/testing` in place of the network (T-030's mail network); no real mail is sent or read, no provider host or DNS is reached. No Cloudflare resource created (the D1 migration applies on deploy; R2 `BLOBS`, the queues and the coordinator are already bound), no environment variable (D-024), no BuildBase call (CR-009 not involved), no screen (backend task; no screenshots). `wrangler dev` starts the Worker and answers `/health`. Files outside the lists, judgment calls and plan gaps are in CR-050.
- Step 1 (handlers and the catch-up): `apps/api/src/features/inbound/`. The sync runs only inside each mailbox's coordinator, as its catch-up sync `inbound` (`context.ts`, registered in `src/events/handlers/index.ts`), one run at a time: `sync.ts` asks `usableMailbox` first, keeps the connect position on its first run (no history), then reads from the cursor stored in `mailbox_syncs` (SYNC_READ_BATCH_MESSAGES per read, SYNC_READS_PER_RUN reads, the cursor kept after each batch; an expired cursor re-reads the RESYNC_THREADS_MAX most recent outreach threads, `resync.ts`), keeps Gmail's watch when the app pushes (`watch.ts`, renewed every GMAIL_WATCH_RENEW_HOURS), retries once after the coordinator refreshes a refused Gmail token, counts skipped mail in one `message.skipped`, and asks for its next run from `gmailSyncPlan` (GMAIL_POLL_SECONDS without push, the catch-up with push) or `imapSyncPlan` (IMAP_POLL_SECONDS), at once when more waits. The coordinator gained `syncNow` and `request.runAgainBy(at)` (CR-050). Handlers (`handlers.ts`): `mail.notification_received` reads now (`inbound.push_read`); `mailbox.connected` starts the sync schedule and reads, for SMTP and IMAP mailboxes too (`inbound.sync_started`); `message.sent` threads what the workspace sent (`inbound.sent_threaded`); `bounce.detected` suppresses a hard-bounced address (reason `bounced`) and calls the coordinator's `recordBounce` under the send's key with the workspace's `sending` values (`inbound.bounce_recorded`). The adapter is opened by `reader.ts` (Gmail's push topic from its provider app; tokens from the coordinator; SMTP and IMAP servers and password from `mailbox_credentials` and the vault).
- Step 2 (parsing and matching): `parse.ts` reads headers with postal-mime (Message-ID, or one made from the SHA-256 of the bytes; In-Reply-To; References; subject; sender and recipients lower case; date) and `dsn.ts` reads RFC 3464 reports. `ingest.ts`: duplicates (same Message-ID in the mailbox) change nothing; `match.ts` applies the three rules in order within the mailbox (references incl. a report's bounced message, Gmail's thread id, sender plus `subjectKeyOf` subject in a thread the sender takes part in); unplaced inbox mail opens a thread only from a known contact (`thread_participants`) or a lookup registered in `outreachDirectory` (company domains and contacts, for T-047 and T-053); everything else is skipped before storage. Stored: raw bytes in R2 at `raw/<workspace>/<message>.eml`, then in one batch the `messages` row (key `sync:<mailbox>:<hash>`), the thread's writes (`plan.ts`) and `message.received` (from outside), `message.stored`, `thread.matched` and `bounce.detected` per reported recipient. Schema `packages/db/src/schema/threads.ts` (`threads`, `thread_participants`, `mailbox_syncs`) and migration `0008_threads.sql` (generated, locked). Events v1 in `packages/core/src/events/inbound-catalog.ts`. New constants SYNC_READ_BATCH_MESSAGES, SYNC_READS_PER_RUN, RESYNC_THREADS_MAX. Demo: `threadsWriter` seeds the five demo threads with their messages and participants (rows only).
- Step 3 (MIME fixtures): `packages/testing/src/fixtures/mime/` (`@ce/testing/fixtures/mime`): Gmail, Outlook (base64, "RE:") and Apple Mail (reply to all with Cc, format=flowed) replies, a reply without threading headers with an encoded "AW:" subject, an auto-reply, a forward with the mailbox in Cc and a colleague's reply to a forward, new messages (one without a Message-ID), a newsletter, and delivery reports from Postfix (message/rfc822), Gmail (text/rfc822-headers, X-Failed-Recipients), Exchange (5.1.10) and a delay warning (4.4.7).
- Tests (Workers pool, 47 new in `features/inbound/`, 1 in the coordinator): `threading.test.ts`: `AC-F025-2 a Gmail reply joins the cold email's thread by In-Reply-To; the sent message opened it`, `AC-F025-2 a reply that arrives before the sent message was threaded opens the thread on the cold email`, `AC-F025-2 a colleague's reply to a forward the mailbox never saw joins by References`, `AC-F025-2 a forward with the mailbox in Cc joins the thread it forwards`, `AC-F025-2 without threading headers, the sender plus the subject (any reply prefix) places the reply`, `AC-F025-2 the same subject from someone outside the thread is not placed by it`, `AC-F025-2 In-Reply-To wins over the subject: a reply naming an older thread joins that one`, `AC-F025-2 Gmail: a message in Gmail's thread joins by its thread id when nothing else places it`; `participants.test.ts`: `AC-F025-2 a reply to all with a colleague in Cc joins the thread and adds the colleague`, `AC-F025-2 a reply copying a whole team stores it with every participant`; `filter.test.ts`: `AC-F025-1 CL-SEC-05 personal mail is skipped before storage: no row, no raw copy, only a count`, `AC-F025-1 a reply in a thread the workspace started is stored raw in R2 with its row`, `AC-F025-1 a new email from a known contact opens a new thread on their record`, `AC-F025-1 mail from a known company's domain is stored, linked to the contact and company the directory names`, `AC-F025-1 what the person writes from their own mail app is kept only inside an outreach thread`, `AC-F025-1 an auto-reply in the thread is stored for triage, which reads its headers`; `bounces.test.ts`: `AC-F025-3 a Postfix report: stored in the thread, bounce.detected, the address suppressed and the mailbox paused by its bounce rate`, `AC-F025-3 CL-EVENT-03 the same bounce.detected delivered twice suppresses and counts once`, `AC-F025-3 Gmail's Mail Delivery Subsystem report (headers only, X-Failed-Recipients) is a hard bounce`, `AC-F025-3 a delay warning is a soft bounce: recorded, nothing suppressed, the bounce rate unchanged`, `AC-F025-3 a report about mail the workspace never sent is not outreach and is skipped`; `dedupe.test.ts`: `AC-F025-4 the same reply delivered twice to the inbox is stored once`, `AC-F025-4 reading the same changes again (a run cut short before its cursor was kept) stores nothing new`, `AC-F025-4 two readers storing the same message at the same moment store it once`, `AC-F025-4 a message without a Message-ID gets one from its bytes: the same bytes twice are one message`, `AC-F025-4 the Sent copies of what the workspace sent are not stored again (IMAP and Gmail)`; `parse.test.ts` (7, over the fixture set: subject keys in several languages, Message-ID reading, Gmail/Outlook/Apple Mail headers, the encoded German reply, the forward, the made-up id, and `AC-F025-3 delivery reports from Postfix, Gmail and Exchange name the bounced message and recipient`); `sync.test.ts`: `AC-F020-2 an IMAP mailbox is read every IMAP_POLL_SECONDS from its stored cursor`, `AC-F019-2 a Gmail mailbox without push is polled every GMAIL_POLL_SECONDS`, `AC-F019-2 with push the watch starts at the first read and is renewed every GMAIL_WATCH_RENEW_HOURS; reads fall back to the catch-up`, `T-031 CL-EVENT-04 a push (mail.notification_received) reads the mailbox at once, under the push's correlation and causation ids`, `T-031 mailbox.connected starts the sync at the connect position: mail from before is never read`, `T-031 an archived workspace's mailbox is not read (usableMailbox first)`, `AC-F020-2 a changed UIDVALIDITY re-reads the outreach threads, storing only what is new`, `AC-F019-3 an expired Gmail history re-reads the outreach threads`, `T-031 a Gmail token the provider refuses is refreshed by the coordinator and the read tried again`, `T-031 a run reads at most SYNC_READS_PER_RUN batches; the rest is read at once by the next run`, `CL-SEC-02 the read's log lines carry counts and codes, never an address, subject or body`; `events.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers F-025's events at version 1 on the mail topic, refusing content and unknown fields`, `CL-EVENT-01 the handlers are registered for the events they read`, `CL-EVENT-03 CL-EVENT-04 message.sent delivered twice opens one thread, with the event's correlation and causation ids`; `pacing/catch-up.test.ts`: `T-031 syncNow runs the syncs at once, and a sync that polls brings the next run forward with runAgainBy`. Unit (`@ce/testing`): `T-031 seeds the five demo threads in the demo mailbox: opened by the cold email, the reply in each`. Every criterion of F-025 (AC-F025-1 to AC-F025-4) has tests by id; T-073's real round trip remains for F-025, so FEATURES.md ticks are left to a person.
- `pnpm verify` green (format, lint, typecheck; unit tests @ce/config 233, @ce/core 73, @ce/ui 54, @ce/db 33, @ce/client 26, @ce/testing 76, @ce/adapters 118, @ce/app 73; Workers tests @ce/api 516, @ce/db 11, @ce/testing 3; budgets API 404 of 3072 KB, app initial JS 210 of 250 KB). A first run failed 24 Workers test files on a circular import (the handler registry statically importing the send feature, `DOMAIN_ERRORS` read before initialisation); the handlers now load those modules on first use and the next run passed. `openapi.json` regenerated: unchanged (no route). `pnpm test:e2e` not run: no UI changed.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: batch sizes, run limits and the re-read bound are constants (CONSTANTS.md and the module together); the D1 bound-parameter chunks (90 ids, 10 participant rows) are named platform limits, as T-009 named Queues'. 04 pass: adapter answers are parsed with the contract's `changeBatchSchema` and `resyncResultSchema`, the watch with zod, event payloads and coordinator inputs with zod; mail is parsed by postal-mime and every header read is validated (Message-IDs by the contract's schema, report fields by pattern). 05 pass: AppError codes `inbound.*`; an unusable mailbox and a failing watch are logged by code; a store conflict is retried once, then `inbound.store_conflict` (retryable). 06 pass: core logger; lines carry counts and codes, never an address, subject or body (tested). 07 pass (largest new file 222 lines, `handlers.ts`; the coordinator's `index.ts` stays at 300; kebab-case). 08 pass. 09 pass (no dependency; postal-mime is D-018's).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-050: created under `apps/api/src/features/inbound/**`, `packages/db/src/schema/threads.ts` and `packages/testing/src/fixtures/mime/**`; edited the May edit files `packages/db/src/schema/index.ts`, `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts` and `packages/testing/src/seed/demo/writers.ts`, plus always-editable files and those CR-050 item (1) names; `apps/api/src/events/queues.ts` needed no change (topic `mail` exists). 03 pass: handlers, the catch-up sync, the schema and the events go through their registries; other features are reached through their exports (`usableMailbox`, `suppress`, `sendingPolicy`, `rawKeyOf`), loaded lazily where a static import would be circular. 04 pass: providers only through `@ce/adapters`' registry. 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: each stored message commits with its thread writes and events in one batch; handlers emit. 07 pass: all reading runs in the mailbox's coordinator, one run at a time (`syncNow` and the alarm share one chain); polls are the coordinator's alarm, no timers. 08 pass: only additions (events, tables, constants, coordinator methods); `openapi.json` regenerated, unchanged.
- CL-TEST: 01 pass (AC-F025-1 to AC-F025-4 named by tests). 02 pass: fake Gmail, fake SMTP and IMAP, scripted refresher, fake clock, local D1 and R2; MIME fixtures with fake addresses. 03 n/a (no new adapter). 04: @ce/core's 90% threshold passes; the Workers pool measures no coverage, every module of `features/inbound/` is exercised by its tests. 05 pass (none skipped; the registry, db and seed tests changed only to name the new handlers, tables, migration and writer, as strict as before).
- CL-SEC: 01 n/a (no route). 02 pass: tokens from the coordinator and passwords from the vault, never stored, logged or emitted; nothing secret in fixtures. 03 n/a (no new webhook; Gmail pushes stay verified by T-025's route before `mail.notification_received`). 04 pass: mail is parsed as data, never executed; nothing from it is rendered. 05 pass: personal mail is dropped before R2 or D1 (tested: no row, no object, only a count); threads are per mailbox, so a private mailbox's mail never joins another's. 06 pass: outside calls only to the mailbox's own provider through its adapter.
- CL-DATA: 01 pass (new migration and lock only). 02 pass: `threads`, `thread_participants` and `mailbox_syncs` have workspace_id, created_at, updated_at and an index starting with workspace_id. 03 pass, EXPLAIN QUERY PLAN on the migrated schema: Message-ID lookup `SEARCH messages USING INDEX messages_workspace_rfc_message_id`, provider thread `threads_workspace_mailbox_provider_thread`, subject `threads_workspace_mailbox_subject`, participants `thread_participants_workspace_thread_address` and `thread_participants_workspace_address`, origin `threads_workspace_origin`, recent threads `threads_workspace_mailbox_last_message`, sync state by primary key; the re-read's messages use `messages_workspace_mailbox_created` (rare path; T-034 should add a thread index, CR-050). 04 pass (`thr_`, `msg_`). 05 pass: raw mail in R2 at `raw/<workspace>/<message>.eml`; rows keep headers only.
- CL-EVENT: 01 pass (five types at version 1, strict schemas; tested). 02 pass (noun.past_tense_verb; ids, counts, codes, the address hash). 03 pass: the four handlers are recorded in processed_events; redelivered `message.sent` and `bounce.detected` change nothing (tested). 04 pass: a push's correlation id and event id reach the stored events; the bounce handler's suppression and the thread handler's `thread.matched` carry the event's correlation and causation ids (tested). 05 n/a (no payload changed).
- Change requests: CR-050 raised (non-blocking).

### T-032 AI model layer

**Status:** done

Kind: ai. Size: L. Features: F-026. Depends on: T-020. Completes: F-026.

ModelProvider, factory, profiles, resolution order, Workers AI default, AI Gateway transport, OpenAI-compatible adapter, usage records.

Steps:

1. Interfaces in core; registry and adapters in packages/adapters/src/models.
2. Profile schema and resolution with capability skipping.
3. Usage recording and spend caps.
4. Settings screen for models.

Creates: `packages/adapters/src/models/**`, `packages/core/src/models/**`, `apps/api/src/features/models/**`, `packages/db/src/schema/models.ts`, `apps/app/src/routes/settings/models/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/platform/settings/registry.ts`; and the files listed in CR-051 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake model server from `@ce/testing` behind a fake Workers AI binding and a fake AI Gateway (`@ce/testing/models` transports), local D1, KV and the vault with a random MASTER_KEY; Workers AI, AI Gateway and outside providers are never called. No Cloudflare resource created (no AI Gateway; the instance admin enters one on the screen), no environment variable (D-024: provider keys go to the vault, the gateway to the instance setting `model_gateway`), no BuildBase call. Files outside the lists, judgment calls and plan gaps are in CR-051.
- Step 1 (interfaces, registry, adapters): `packages/core/src/models/` (`@ce/core/models`): `ModelProvider` (`chat`, `structured`, optional `embed`), capabilities, tasks and their needs, the profile schema, `resolveProfile`, cost estimate and `spendStatus`, MODEL_ERRORS, `quoteUntrusted`. `packages/adapters/src/models/`: `registerModelProvider(manifest, factory)` in `registry.ts` (one line per provider), manifests with a model catalog and estimated prices, the AI Gateway transport (`compat/`: OpenAI-compatible client over the gateway's `/compat` endpoint, `<provider>/<model>`, the provider's key), Workers AI (the Worker's `AI` binding with the gateway option, else the gateway with a Cloudflare token), OpenAI and Anthropic, and the shared contract suite (`contract/test/suite.ts`, six checks) run for each adapter and transport.
- Step 2 (profiles and resolution): `model_profiles` keyed by slot `level:scope:task`; order request, campaign, mailbox, member, workspace, instance, then the built-in Workers AI default (`apps/api/src/features/models/defaults.ts`); within a level the task's profile before every-task; skipped when the profile or its provider lacks a needed capability or is not installed, and below the workspace when the workspace's `models` rules refuse it (members may not choose, or the provider is not allowed). Routes `/v1/models` (overview, profiles per slot, keys, instance profiles and keys), registered in `src/http/routes/index.ts` with the settings sections `models` (workspace) and `model_gateway` (instance).
- Step 3 (usage and spend caps): `createModelRunner(context)` (`run.ts`) resolves, refuses at the month's cap (429 `model.spend_cap_reached`), builds the provider through the registry with the key its profile names, times the call, validates structured output with the caller's zod schema (asked again MODEL_INVALID_OUTPUT_RETRIES times, then `model.invalid_output`) and records every call in `model_usage` (tokens, latency, level and slot, provider, model, key source, prompt version, estimated cost, outcome, error code) and its month and task in `model_spend`. Schema `packages/db/src/schema/models.ts`, migration `0009_models.sql` (generated, locked). New constants MODEL_CALL_TIMEOUT_SECONDS, MODEL_INVALID_OUTPUT_RETRIES, MODEL_SPEND_WRITE_ATTEMPTS. Demo: `modelsWriter` seeds drafting on Workers AI large, this month's calls per task and a $5 cap (61% spent).
- Step 4 (Settings: models): `apps/app/src/routes/settings/models/` from design/screens/Settings.dc.html: each task's model (select, saves or removes the workspace profile) and this month's calls, the spend notice against the cap, members and spend (switch, allowed providers, cap), provider keys (side sheet, masked), AI Gateway for instance admins, a notice when no model can be reached; linked from Settings. Screenshots: `docs/screenshots/models/1280-light.png`, `1280-dark.png`, `375-light.png`, `375-dark.png`, `key-1280-light.png`, `key-1280-dark.png`, `key-375-light.png`, `key-375-dark.png`; `docs/screenshots/settings/*` updated for the new row.
- Tests: core `resolve.test.ts`: `AC-F026-1 picks the most specific level: request, campaign, mailbox, member, workspace, instance`, `AC-F026-1 skips a profile that lacks a needed capability and takes the next level`, `AC-F026-1 skips a profile whose provider cannot do the task, or is not installed`, `AC-F026-1 within a level a profile for the task comes before one for every task`, `AC-F026-1 a campaign, mailbox or member profile applies only to its own campaign, mailbox or member`, `AC-F026-1 answers no profile when nothing can do the task`, `AC-F026-4 below the workspace, a provider outside the allowed list is skipped; the workspace's own choice is not`, `AC-F026-4 when members may not choose, only the workspace's and the instance's profiles count`; `models.test.ts`: `AC-F026-3 estimates a call's cost ...`, `AC-F026-3 counts spend per UTC month`, `AC-F026-3 a cap is reached at its value, with an alert from AI_SPEND_ALERT_RATIO of it`, `CL-AI-04 quotes untrusted text so it cannot close its own markers`. Adapters: `AC-F026-2 MODEL-01` to `MODEL-06` for Workers AI (binding), Workers AI (AI Gateway), OpenAI and Anthropic; `AC-F026-2 a new provider is one manifest and one factory, then built like any other`, `AC-F026-2 installs Workers AI, OpenAI and Anthropic, each from its manifest`, the transport tests, `CL-AI-03 reads JSON, or JSON in a code fence; anything else is model.invalid_output`. Workers pool (`features/models/`): `run.test.ts` (`AC-F026-1 with nothing stored, a task runs on the built-in Workers AI default through the binding`, `AC-F026-1 a mailbox's profile wins ...`, `AC-F026-1 a profile without structured output is skipped for triage ...`, `AC-F026-2 Anthropic runs through the instance's AI Gateway with the workspace's key from the vault`, `AC-F026-2 a profile on the instance's key fails with model.key_missing ...`, `AC-F026-2 without a binding, Workers AI goes through the gateway with the instance's Cloudflare token`, `AC-F026-4 a request naming a provider outside the allowed list is skipped ...`, `CL-AI-03 an answer that does not match the schema is asked again once, then fails as model.invalid_output`), `usage.test.ts` (`AC-F026-3 every call records tokens, latency, profile, prompt version and estimated cost, and adds to the month`, `AC-F026-3 a failed call is recorded with its code; a rate limit is model.unavailable and retryable`, `AC-F026-3 once the month's spend reaches the cap, calls are refused before reaching a model`), `routes.test.ts` (overview, profiles saved, audited and removed, mailbox scope checks, `AC-F026-4 a member's model must use a provider the workspace allows ...`, instance profiles, `CL-SEC-02 a workspace key is saved in the vault, answered only masked, and forgotten; it needs a recent sign-in`). App (jsdom) `test/models.test.tsx` (6, incl. axe and `CL-UI-04`); browser `e2e/models.e2e.ts` (`AC-F026-1 AC-F026-3 ...`, `AC-F026-4 ...`, `CL-UI-05 CL-UI-06 ...`). Testing: `T-032 seeds drafting on Workers AI's large model ...`, the fake transports. Every criterion of F-026 (AC-F026-1 to AC-F026-4) has tests by id; FEATURES.md ticks are left to a person.
- `pnpm verify` green (unit: core 88, adapters 152, app 79, testing 79, config 233, db 33, client 26, ui 54; Workers: api 534, db 11, testing 3; budgets API 415 of 3072 KB, app initial JS 219 of 250 KB). `pnpm test:e2e` green (app 28, ui 16, client 3). `openapi.json` and the client regenerated (five `/v1/models` paths, nine operations).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: timeouts, retries and write attempts are constants; catalog prices are provider data. 04 pass: provider and binding answers, request bodies, settings and structured output parsed with zod. 05 pass: AppError codes `model.*`, retryable only for unavailable providers. 06 pass: core logger; lines carry task, provider, level and token counts, never a key or text (tested: the key appears in no usage row or log). 07 pass (largest new file 252 lines, a test; `run.ts` 204). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries; providers called only in `packages/adapters`). 02 pass with CR-051 (files outside the lists named there). 03 pass: providers through `registerModelProvider`, routes and settings sections through their registries, the DB schema through its index. 04 pass: every model call from `packages/adapters/src/models`; the API only builds providers through the registry. 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: profile changes write their audit entry in the same batch; no event other features react to (none added). 07 n/a (no per-mailbox work). 08 pass: only additions.
- CL-TEST: 01 pass (AC-F026-1 to AC-F026-4 named). 02 pass: fake model server, fake binding and gateway, fake clock, local D1. 03 pass: four adapter/transport pairs run the shared model contract suite. 04 pass: core over 90%, app over 80%; every module of `features/models/` is exercised. 05 pass (none skipped; changed tests only name the new tables, migration, paths, writer and setting, as strict as before).
- CL-AI: 01 pass: the runner is the only caller; resolution order as above. 02 pass: every call records the caller's `promptVersion` (no prompt files in this task). 03 pass: invalid output asked again once, then `model.invalid_output` (tested). 04 pass: `quoteUntrusted` and `UNTRUSTED_TEXT_RULE` for callers; providers get no tools. 05 n/a: no classifier or checker here (T-033). 06 pass: usage and spend caps tested in the Workers pool.
- CL-UI: 01 pass (lint design tokens; only `@ce/ui`). 02 pass (no Letter or marker). 03 pass: sentence case, buttons name their action, problems say what to do. 04 pass: loading skeleton, error notice and the no-model notice (component test). 05 pass: axe clean in jsdom and in Chromium at 375 and 1280 px, both themes; labelled controls. 06 pass: no sideways scroll; screenshots above. 07 pass (strings in en.json). 08 pass (`@ce/client` hooks only).
- Change requests: CR-051 raised (non-blocking).

### T-033 Triage

**Status:** done

Kind: ai. Size: L. Features: F-027. Depends on: T-031, T-032. Completes: F-027.

Header rules, the classifier with structured output, intent actions and the needs-review path.

Steps:

1. Rules module; classifier prompt and schema.
2. Actions per intent emitting events (stop, pause, suppress, referral).
3. Evaluation: use data/eval/triage/*.jsonl (real, anonymised, provided by the owner) when present; otherwise build at least 150 synthetic labelled replies in data/eval/synthetic/triage marked synthetic. `pnpm verify` enforces an accuracy floor on whichever exists.

Creates: `apps/api/src/features/triage/**`, `packages/testing/src/fixtures/triage/**`, `data/eval/synthetic/triage/**`

May edit: `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`; and the files listed in CR-052 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake model server from `@ce/testing` behind a fake Workers AI binding, the fake SMTP and IMAP servers, local D1 and R2 and a fake clock; Workers AI, AI Gateway and outside providers are never called, no real mail host is reached. No Cloudflare resource, no environment variable (D-024), no BuildBase call, no screen. Files outside the lists, judgment calls, the evaluation's limits and plan gaps are in CR-052.
- Step 1 (rules, prompt, schema): `apps/api/src/features/triage/`: `rules.ts` (a delivery report is a bounce; `Auto-Submitted` other than `no`, `X-Autoreply`, `X-Autorespond` and `Precedence: auto_reply, bulk, junk` mark an automatic reply; the List-Unsubscribe mailto subject is an unsubscribe), `clean.ts` (newest text only: Gmail, wrapped Gmail, Outlook and translated quote headers, `>` lines, signatures and "Sent from" footers cut; HTML-only mail read as text; TRIAGE_TEXT_MAX_CHARACTERS), `read.ts` (raw copy from R2 parsed with postal-mime; attachments by name only), `prompts/classify-v1.ts` (version `triage.classify.v1`, email text quoted with `quoteUntrusted`, our last email quoted apart), `schema.ts` (intent, confidence, summary, questions, proposed_times, return_date, referral, follow_up_date, language), `classify.ts` (task `triage` through `createModelRunner` only; Needs a look below TRIAGE_CONFIDENCE_MIN, on invalid output, spend cap or no model; retryable failures retry the event). Events `triage.completed` and `triage.needs_review` v1 (topic `ai`, ids, intent, actions and dates only) in `packages/core/src/events/triage-catalog.ts`; table `triage_results` (migration `0010_triage.sql`).
- Step 2 (actions per intent): `intents.ts` holds the intent table of docs/REFERENCE.md; `triage.ts` (handler `triage.message_triaged` on `message.stored`, registered in `src/events/handlers/index.ts`) writes the row and its event in the handler's batch, suppresses unsubscribes account-wide with `suppressAddress` (source `reply`), and carries every other action (`stop_company`, `stop_contact`, `pause_contact` with `resumeOn` the day after the return date, `close_contact`, `notify_owner`, `follow_up` with `followUpOn`, `create_referral`) and the reply mode in `triage.completed` for T-035, T-038, T-039 and the prospect tasks. Demo: `triageWriter` labels the five demo replies.
- Step 3 (evaluation): no `data/eval/triage/*.jsonl` yet, so `data/eval/synthetic/triage/replies.jsonl` (165 replies, 15 per intent, marked synthetic) runs in `pnpm verify` (`eval.test.ts`): each reply as a Gmail reply with our email quoted, parsed, cleaned, prompted, run through the model runner and validated, with the reference stand-in from `@ce/testing/fixtures/triage` as the classifier: 163 of 165 right (98.8%, floor TRIAGE_EVAL_ACCURACY_MIN 0.85), 14 of 14 return dates and 15 of 15 referral addresses. This measures the pipeline, not a model (CR-052 item 3); a synthetic set cannot pass G1 (D-022).
- Tests: `rules.test.ts`: `AC-F027-1 a delivery report is a bounce, before anything else is read`, `AC-F027-1 Auto-Submitted, X-Autoreply, X-Autorespond and Precedence mark an automatic reply`, `AC-F027-1 an out-of-office from a mail server is recognised by its headers`, `AC-F027-1 mail to the List-Unsubscribe mailto is an unsubscribe; a plain reply is left to the classifier`, cleaning tests (Gmail, Outlook, signatures, translations, HTML), `AC-F027-4 each intent runs its actions from the intent table`, `AC-F027-4 an out-of-office resumes the day after its return date; not now follows up on its date`. `automatic.test.ts` (Workers pool): `AC-F027-1 a bounce is labelled by its report and never reaches a model`, `AC-F027-1 an automatic reply stays an automatic reply, whatever the model says`, `AC-F027-1 AC-F027-4 an absence notice pauses the contact until the day after its return date`, `AC-F027-1 AC-F027-4 mail to the unsubscribe address is suppressed without a model call`. `triage.test.ts`: `AC-F027-2 AC-F027-4 an interested reply is classified, stored and announced with its actions`, `AC-F027-2 CL-AI-02 CL-AI-04 CL-AI-06 the model reads the newest text as quoted data, and the call is recorded`, `AC-F027-4 an unsubscribe reply suppresses the sender everywhere and stops the contact`, `AC-F027-4 a referral and a not-now reply carry their actions and dates; the referral stays in the row`, `AC-F027-3 below TRIAGE_CONFIDENCE_MIN the thread is labelled Needs a look and nothing runs`, `AC-F027-3 CL-AI-03 an answer that fails validation twice is left to a person`, `a model that is down retries the event; CL-EVENT-03 a redelivered event triages once`. `catalog.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers triage.completed and triage.needs_review ...`, `AC-F027-4 every intent and action of the table is one the catalog accepts`, the outbound skip. `eval.test.ts`: `CL-AI-05 AC-F027-2 the labelled set reaches TRIAGE_EVAL_ACCURACY_MIN through the whole pipeline`, `CL-AI-05 scores per intent and refuses a set that is too small or lopsided`. Testing: `T-033 labels each demo reply with its intent, summary and actions, once`. Every criterion of F-027 (AC-F027-1 to AC-F027-4) has tests by id; FEATURES.md ticks are left to a person.
- `pnpm verify` green (unit: core 88, adapters 152, app 79, testing 80, config 233, db 33, client 26, ui 54; Workers: api 560, db 11, testing 3; budgets API 427 of 3072 KB, app initial JS 219 of 250 KB). `openapi.json` unchanged (no route); no screen, so no screenshots and no e2e change.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: TRIAGE_CONFIDENCE_MIN and the six new TRIAGE_* constants from `@ce/core/constants`. 04 pass: the event payload, the stored message (postal-mime) and the model's answer (zod, through the runner) are parsed; eval lines with zod. 05 pass: AppError codes `triage.message_missing`, `triage.raw_missing` (retryable), `triage.unreadable`; model failures mapped, none swallowed. 06 pass: core logger; `triage.decided` logs status, intent and source, never text or addresses. 07 pass (largest file 260 lines, a test; `triage.ts` 210). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-052 (files outside the lists named there). 03 pass: the handler through the handler registry, events through the catalog, the table through the schema index. 04 pass: model calls only through `createModelRunner` and `@ce/adapters/models`. 05 pass: D1 only through the handler's scoped repository and `forInstance` in `suppress`. 06 pass: the row and `triage.completed` or `triage.needs_review` commit with the processed mark; the handler calls no other handler. 07 n/a: triage runs in the queue consumer, not per mailbox. 08 pass: only additions.
- CL-TEST: 01 pass (AC-F027-1 to AC-F027-4 named). 02 pass: fake model server, fake binding, fake mail servers, fake clock, local D1 and R2. 03 n/a (no adapter). 04 pass: core over 90%; every module of `features/triage/` is exercised in the Workers pool. 05 pass (none skipped; changed tests only name the new table, migration, handler and writer, as strict as before).
- CL-AI: 01 pass: `createModelRunner` only, task `triage` with its resolution order. 02 pass: `prompts/classify-v1.ts`, `triage.classify.v1` recorded on every call (tested). 03 pass: invalid output asked again once, then Needs a look (tested). 04 pass: the reply, its subject and attachment names and our last email are quoted with `quoteUntrusted` under `UNTRUSTED_TEXT_RULE`; no tools (tested with a reply that tries to close its marker). 05 pass with CR-052 item 3: the evaluation runs in `pnpm verify` with its floor, on the synthetic set through the stand-in. 06 pass: usage rows with task, prompt version and outcome (tested); the runner refuses at the spend cap, which labels Needs a look.
- CL-EVENT: 01 pass (two types at v1 with zod schemas; tested). 02 pass: `noun.past_tense_verb`-style names in the catalog's pattern, payloads of ids, intent, actions and dates (tested: no text, no referral address). 03 pass: processed mark with the row, a row per message checked first, suppression idempotent (redelivery tested). 04 pass: correlation and causation kept on `triage.completed` and the suppression events (tested). 05 n/a (new events).
- Change requests: CR-052 raised (non-blocking).

### T-034 Unified inbox API, search and live updates

**Status:** done

Kind: backend. Size: M. Features: F-028. Depends on: T-033, T-016.

Visibility-aware thread query, counters, FTS5 search with operators, saved views and the WorkspaceLive Durable Object.

Steps:

1. Thread list and search routes; FTS5 virtual table migration.
2. Counters maintained by handlers.
3. WebSocket channel filtered by visibility.
4. Ownership (CR-028): call `authorizeContentRead` before returning a thread's content, and use the same rules for the mailbox ids a person may see in lists, search, counters and live updates.

Creates: `apps/api/src/features/inbox/**`, `apps/api/src/objects/workspace-live/**`, `packages/db/src/schema/inbox.ts`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`, `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`; and the files listed in CR-053 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested on local D1, R2, KV and Durable Objects in the Workers pool, with the fake BuildBase deciding each caller's keys and MIME fixtures from `@ce/testing/fixtures/mime`; no mail host, model or outside service is called. No Cloudflare resource was created (the `WorkspaceLive` namespace is created by Cloudflare on the next deploy, migration tag `v2`), no environment variable (D-024), no screen (T-037 builds the inbox screens), so no screenshots or e2e change. Files outside the lists, judgment calls and follow-ups are in CR-053.
- Step 1 (thread list, search, FTS5): `packages/db/src/schema/inbox.ts`: `inbox_threads` (the inbox's index, one row per thread), `thread_counters`, `saved_views`, `inbox_search_documents`; migration `0011_inbox.sql` (generated, with the contentless FTS5 table `inbox_search` and its insert and delete triggers appended, and the thread index `messages_workspace_thread` asked by CR-050), locked. `apps/api/src/features/inbox/`: `list.ts` (one select over `inbox_threads` for the visible mailboxes, bound as one JSON parameter, newest activity first, INBOX_PAGE_SIZE, keyset `before=<ms>:<thr_id>`), `search.ts` (words as quoted FTS5 prefix phrases; `from:`, `to:`, `mailbox:`, `company:` as filters), `thread.ts`, `intent.ts`, `views.ts`, `http/` (`GET /v1/threads`, `/v1/threads/counts`, `/v1/threads/{id}`, `PUT /v1/threads/{id}/intent`, `GET /v1/search`, `/v1/saved-views`, `POST /v1/live/tickets`, `GET /v1/live`), registered in `src/http/routes/index.ts`; keys `threads.read_shared` and `threads.label` in docs/permissions.md. `openapi.json` and the client regenerated.
- Step 2 (counters by handlers): `counters.ts` and `indexing.ts`; handlers `inbox.thread_indexed` (`thread.matched`) and `inbox.label_indexed` (`triage.completed`, `triage.needs_review`) in `src/events/handlers/index.ts`: the row is worked out from `threads`, `messages`, `thread_participants` and `triage_results` inside the handler's batch, and the counters (`all`, `needs_reply`, `needs_review`, one per intent, per mailbox) move out and back in the same transaction (new scoped subqueries and expressions in `@ce/db`, CR-053). Demo: `inboxWriter` indexes the five demo threads.
- Step 3 (live updates): `apps/api/src/objects/workspace-live/` (`WorkspaceLive`, one per workspace, hibernating WebSockets, binding `WORKSPACE_LIVE` and migration tag `v2` in `wrangler.jsonc`, exported from `src/index.ts`); a one-time ticket in KV (`live.ts`) carries the member's readable mailboxes; `inbox.live_notified` tells the object after the index commits, which sends ids only to sockets that may see the mailbox and asks sockets older than VISIBLE_MAILBOX_CACHE_SECONDS to renew (close code 4001).
- Step 4 (ownership, CR-028): `visible.ts` reads the mailboxes through `visibleResources` (cached VISIBLE_MAILBOX_CACHE_SECONDS); lists, search, threads and live updates use `full` and `audited` mailboxes, counts also `metadata` ones; `GET /v1/threads/{id}` and the intent pick call `authorizeContentRead`, and an audited admin's list page audits each private mailbox on it.
- Tests: `indexing.test.ts`: `AC-F028-1 AC-F028-2 each matched message updates its thread's row and the mailbox's counters`, `AC-F028-2 triage labels move a thread between counters, and a person's pick moves it again`, `AC-F028-2 CL-EVENT-03 redelivered and out-of-order events count each thread once`, `AC-F028-3 indexes subject, sender, recipients and cleaned text; the text is not kept in the row`. `routes.test.ts`: `AC-F028-1 lists the threads of visible mailboxes, newest activity first, a page at a time`, `AC-F028-1 pages by (last activity, id) and filters by counter`, `AC-F028-1 CL-SEC-05 admins see that a private mailbox has threads, and read them only when allowed, audited`, `AC-F028-2 answers each filter's count from the counters, per view`, `CR-028 answers the thread's messages, oldest first, with their newest text and the label`, `CR-052 a person picks the intent of a Needs a look thread; the label is kept and its actions announced`, `CR-052 picking unsubscribe suppresses the sender; a thread without a triaged reply has nothing to label`. `search.test.ts`: `AC-F028-3 turns operators into filters and words into quoted FTS5 phrases`, `AC-F028-3 CL-SEC-04 typed FTS5 syntax stays text: quotes are doubled, bare symbols dropped`, `AC-F028-3 finds threads by words in subject, people and text, with operators as filters`, `AC-F028-3 CL-SEC-05 never finds threads in mailboxes the member may not read`. `live.test.ts`: `AC-F028-4 open inboxes hear about a changed thread only when they may read its mailbox`, `AC-F028-4 a ticket opens one socket once; without a WebSocket upgrade nothing opens`, `AC-F028-4 a socket whose visible mailboxes are older than VISIBLE_MAILBOX_CACHE_SECONDS is asked to renew`, `AC-F028-4 CL-EVENT-03 waits for the thread index before telling anyone`. `perf.test.ts`: `CL-PERF-02 AC-F028-1 answers a page under INBOX_LIST_P95_MS at p95 over 2400 threads`, `CL-DATA-03 the list, counts, thread and search queries read through indexes starting with workspace_id`. `views.test.ts`: `F-028 a member saves, lists, replaces and removes their own named views`. `packages/db/test/expressions.test.ts`: `AC-F004-1 subqueries for updates and filters keep the workspace filter`, `AC-F004-2 counters, long id lists and full-text matches need no SQL in features`, `AC-F004-1 an insert can skip rows a unique index already holds`. Testing: `T-034 indexes each demo thread for the inbox list, its counters and search, once`. Every criterion of F-028 (AC-F028-1 to AC-F028-4) has API tests by id; T-037 adds the screens and the Playwright inbox flow; FEATURES.md ticks are left to a person.
- `pnpm verify` green (unit: core 88, adapters 152, app 79, testing 81, config 233, db 36, client 26, ui 54; Workers: api 582, db 11, testing 3; budgets API 439 of 3072 KB, app initial JS 219 of 250 KB). Two earlier runs each had one unrelated test time out under the parallel load (`raw-client-lint` in db, two `findBy` waits in app); both pass alone and in the green run. `openapi.json` and `packages/client/src/generated/` regenerated (`GET /v1/live` is hidden from them, like the OAuth callback).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: INBOX_PAGE_SIZE, VISIBLE_MAILBOX_CACHE_SECONDS and INBOX_LIST_P95_MS from `@ce/core/constants`; no new constant. 04 pass: queries, params and bodies by the routes' zod schemas, event payloads, the KV ticket and cache, the live viewer and change parsed with zod. 05 pass: AppError codes `inbox.not_indexed_yet` (retryable), `inbox.nothing_to_label`, `inbox.live_ticket_invalid`, `inbox.upgrade_required`; an unreachable live object is logged by code, by design (CR-053). 06 pass: core logger only; logs carry counts and codes, never text or addresses. 07 pass (largest new file 269 lines, a test). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries; no `sql` outside `@ce/db`). 02 pass with CR-053. 03 pass: routes, handlers, the schema index, the Durable Object export and binding through their registries. 04 n/a (no provider). 05 pass: every query through scoped repositories; the subqueries keep the workspace filter (tested). 06 pass: index rows and counters commit with the processed mark; the intent pick writes the row, audit and `triage.completed` in one batch; handlers never call each other (live waits on the processed mark). 07 n/a (no per-mailbox work). 08 pass: only additions (openapi diff adds paths; no event changed).
- CL-TEST: 01 pass (AC-F028-1 to AC-F028-4 named). 02 pass: fake BuildBase, MIME fixtures, local D1, R2, KV and Durable Objects; no real host. 03 n/a. 04 pass: every module of `features/inbox/` and `objects/workspace-live/` is exercised in the Workers pool; `@ce/db` unit coverage above its 80% floor with the new expressions tested. 05 pass (none skipped; changed tests only name the new tables, migration, paths, handlers, keys and writer).
- CL-SEC: 01 pass: every route names `threads.read_shared` or `threads.label` (`GET /v1/live` is public: its one-time ticket is the credential, issued under `threads.read_shared`); the permission doc test covers them. 02 pass: no secret anywhere. 03 n/a (no webhook). 04 pass: search text reaches FTS5 only as quoted phrases (tested with typed syntax); bodies are returned as data, never executed. 05 pass: private mailboxes stay their owner's in lists, search, threads and live updates; admins see counts, and content only when allowed, audited (tested). 06 pass: no outside call.
- CL-DATA: 01 pass (new migration only, locked; guard green). 02 pass: the four new tables have workspace_id, created_at, updated_at and an index starting with workspace_id (tested); the FTS5 tables are reached only through `inbox_search_documents`. 03 pass: EXPLAIN QUERY PLAN for the list, counters, a thread's messages and search (tested). 04 pass: `thr_`, `mbx_`, `msg_` ids; saved views keyed by member and name (CR-053). 05 pass: message text is in R2 and the FTS5 index only; the trigger clears it from the row (tested).
- CL-PERF: 01 pass (budgets below). 02 pass: p95 of 30 list requests over 2,400 seeded threads under INBOX_LIST_P95_MS on local D1 (no `pnpm bench:inbox` script exists, CR-053). 03 pass: lists keyset-paged by INBOX_PAGE_SIZE; a thread shows its newest INBOX_PAGE_SIZE messages; saved views capped at INBOX_PAGE_SIZE.
- Change requests: CR-053 raised (non-blocking).

### T-035 Reply drafting

**Status:** done

Kind: ai. Size: L. Features: F-029. Depends on: T-033. Completes: F-029.

Context assembly from ten layers, the drafting call, code checks, one regeneration and rewrite instructions.

Steps:

1. Context builder with trim order and tests.
2. Checker for evidence and offer facts.
3. Draft rows and events; outdated handling.

Creates: `apps/api/src/features/drafting/**`, `packages/db/src/schema/drafts.ts`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`; and the files listed in CR-054 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake model server from `@ce/testing` behind a fake Workers AI binding, the fake SMTP and IMAP servers, local D1 and R2 and a fake clock; Workers AI, AI Gateway and outside providers are never called, no real mail host is reached. No Cloudflare resource, no environment variable (D-024), no BuildBase call, no route and no screen (so no screenshots or e2e change; T-036 and T-037 add them). Files outside the lists, judgment calls, the evaluation's limits and follow-ups are in CR-054.
- Step 1 (context builder with trim order): `apps/api/src/features/drafting/context/`: `layers.ts` (the ten layers and their labels E, M, F, Q), `build.ts` (rules from the mailbox and the intent's reply mode, the signature, the thread and its triage row, and the other layers from `sources.ts`, the `draftingSources.define(layer, name, load)` extension point for offers, research, sequences, prospects, memory, voice and scheduling; MEMORY_TOP_K), `thread.ts` (newest DRAFT_THREAD_MESSAGES_MAX messages oldest first, text from R2 with quotes cut, ours or theirs, dates; one line per colleague's thread at the company from this or shared mailboxes only), `trim.ts` (over DRAFT_CONTEXT_MAX_CHARACTERS: memory dropped, then older messages summarised keeping THREAD_FULL_MESSAGES, then top EVIDENCE_TOP_K, then only answers matching the questions). Prompt `prompts/draft-v1.ts` and `prompts/context-v1.ts` (version `drafting.reply.v1`; mail, pages, memory and triage readings quoted with `quoteUntrusted`).
- Step 2 (checker): `check/checker.ts` and `check/text.ts`: prospect claims cite stored evidence or the prospect's own message, product claims an offer fact or approved answer, no unknown label, no figure the context does not give, no price unless published, only the booking link and the product site as links, every question answered or listed, length (DRAFT_REPLY_MAX_WORDS, DRAFT_SHORT_REPLY_MAX_WORDS), language, no signature in the body (`send` adds it), one next step. `generate.ts` runs the model through `createModelRunner` (task `drafting`) and regenerates once (DRAFT_MAX_REGENERATIONS) with the failed checks named; `rewrite.ts` (`rewriteDraft`) rewrites on a person's instruction through the same checks.
- Step 3 (rows, events, outdated): table `drafts` and `draft_versions` (`packages/db/src/schema/drafts.ts`, migration `0012_drafts.sql`, generated and locked); events `draft.created`, `draft.outdated`, `draft.check_failed` v1 (topic `ai`, ids and codes only); handlers `drafting.reply_drafted` (`triage.completed`) and `drafting.drafts_outdated` (`message.stored`) in `src/events/handlers/index.ts` (`draft.ts`, `store.ts`, `handlers.ts`). Demo: `draftsWriter` writes four demo drafts (three waiting for approval, Daniel's Xero reply needing input) with five versions.
- Tests: `context.test.ts`: `AC-F029-1 renders rules, voice, offer facts, angle, company, contact, thread, triage, memory and scheduling in order`, `AC-F029-1 trims memory first, then older messages, then evidence, then answers, and nothing else`, `AC-F029-1 reads the mailbox, signature, thread, triage and sources, and keeps MEMORY_TOP_K items`, `AC-F029-1 CL-SEC-05 summarises colleagues' threads from this and shared mailboxes, never a private one`. `checker.test.ts` (planted fabrications): `AC-F029-2 passes a draft whose claims all cite the context`, `AC-F029-2 a claim about the prospect without stored evidence fails`, `AC-F029-2 a citation of evidence that is not stored fails`, `AC-F029-2 a product claim that matches no offer fact or approved answer fails`, `AC-F029-2 a figure the context does not give fails, even when the claim cites a source`, `AC-F029-2 no price unless the offer's pricing is published`, `AC-F029-2 only the booking link and the product site may be linked`, `AC-F029-2 every question is answered or listed as one the context cannot answer`, `AC-F029-2 length, language, signature and one next step are checked`. `drafting.test.ts`: `AC-F029-1 AC-F029-2 an interested reply gets a checked draft waiting for approval`, `AC-F029-1 CL-AI-02 CL-AI-04 CL-AI-06 the prompt holds the ten layers in order, mail quoted as data, and the call is recorded`, `AC-F029-3 a draft that fails a check is written once more with the problems named, and passes`, `AC-F029-3 a second failure lands as Needs your input with the checks it failed`, `AC-F029-3 CL-AI-03 when no model gives a valid answer the draft needs input, with nothing to show`, `drafts nothing for an intent with no reply, and a short reply for a referral`, `a model that is down retries the event; CL-EVENT-03 a redelivered event drafts once`. `outdated.test.ts`: `AC-F029-4 a new message from the prospect marks the waiting draft outdated and it is redrafted`, `AC-F029-4 an unsubscribe discards the waiting draft; an absence notice gives it back as it was`, `AC-F029-4 an older reply triaged late never replaces the draft of a newer one`. `rewrite.test.ts`: `AC-F029-2 a rewrite follows the person's instruction, passes the same checks and records who asked`, refusals. `catalog.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers draft.created, draft.outdated and draft.check_failed ...`, `AC-F029-2 AC-F029-3 every check code and input reason is one the catalog accepts, and nothing else`. `eval.test.ts`: `CL-AI-05 AC-F029-2 the labelled set reaches DRAFT_CHECK_EVAL_ACCURACY_MIN`. Testing: `T-035 drafts each demo reply that asks for an answer, once, with its versions`. Every criterion of F-029 (AC-F029-1 to AC-F029-4) has tests by id; FEATURES.md ticks are left to a person.
- Evaluation (CL-AI-05): no `data/eval/drafting/` yet, so the synthetic `data/eval/synthetic/drafting/checks.jsonl` (60 cases, 20 clean, 40 with planted problems, marked synthetic) runs in `pnpm verify`: 58 of 60 judged exactly (96.7%, floor DRAFT_CHECK_EVAL_ACCURACY_MIN 0.95), all 20 clean drafts pass; the two misses are labelled on purpose (fabrications left out of the claims list with no figure, which code cannot see). A synthetic set cannot pass G1 (D-022).
- `pnpm verify` green (unit: core 88, adapters 152, app 79, testing 82, config 233, db 36, client 26, ui 54; Workers: api 612, db 11, testing 3; budgets API 452 of 3072 KB, app initial JS 219 of 250 KB). Two full runs each had one unrelated test time out under the parallel load (`raw-client-lint` in db, a `findBy` wait in the app's provider apps test, as T-034 saw); both pass alone and in the green run of the test, Workers and budget steps after format, lint and typecheck passed. `openapi.json` unchanged (no route).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: eleven new DRAFT_* constants in CONSTANTS.md and `@ce/core/constants`, plus DRAFT_MAX_REGENERATIONS, THREAD_FULL_MESSAGES, EVIDENCE_TOP_K, MEMORY_TOP_K. 04 pass: event payloads, the model's answer (zod through the runner), the rewrite request and eval lines parsed with zod. 05 pass: AppError codes `drafting.thread_missing`, `drafting.draft_not_found`, `drafting.not_rewritable`, `drafting.version_changed`; model failures mapped, retryable ones rethrown. 06 pass: core logger; logs carry statuses, counts and codes, never text. 07 pass (largest new file under 300 lines). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-054. 03 pass: handlers, the event catalog, the schema index and the `draftingSources` extension point. 04 pass: model calls only through `createModelRunner`. 05 pass: D1 only through scoped repositories. 06 pass: draft rows, versions and their events commit with the processed mark (or one unit of work for a rewrite); handlers never call each other. 07 n/a: drafting runs in the queue consumer, no per-mailbox work or long wait. 08 pass: only additions (no route, no event changed).
- CL-TEST: 01 pass (AC-F029-1 to AC-F029-4 named). 02 pass: fake model server and binding, fake mail servers, fake clock, local D1 and R2. 03 n/a (no adapter). 04 pass: every module of `features/drafting/` is exercised in the Workers pool. 05 pass (none skipped; changed tests only name the new tables, migration, handlers and writer, as strict as before).
- CL-AI: 01 pass: `createModelRunner` only, task `drafting` with its resolution order (mailbox scope). 02 pass: `prompts/draft-v1.ts` and `prompts/context-v1.ts`, `drafting.reply.v1` recorded on every call and version row (tested). 03 pass: invalid output asked again once by the runner, then Needs your input (tested). 04 pass: mail, evidence, memory and triage readings quoted with `quoteUntrusted` under `UNTRUSTED_TEXT_RULE`; no tools (tested with a reply that tries to close its marker). 05 pass with CR-054 item 3: the checker's evaluation runs in `pnpm verify` with its floor, on the synthetic set. 06 pass: usage rows with task, prompt version and outcome (tested); the runner refuses at the spend cap, which lands the draft as Needs your input (`spend_cap`).
- CL-EVENT: 01 pass (three types at v1 with zod schemas; tested). 02 pass: `noun.past_tense_verb`-style names, payloads of ids, versions, statuses and check codes (tested: no body). 03 pass: processed mark with the rows, a draft per message checked first, versions unique per draft (redelivery tested). 04 pass: correlation and causation kept (tested). 05 n/a (new events).
- Change requests: CR-054 raised (non-blocking).

### T-036 Approval and sending replies

**Status:** done

Kind: fullstack. Size: M. Features: F-030. Depends on: T-035, T-030.

Approval permissions, undo timer on the coordinator, in-thread send, diff and audit, reminders.

Steps:

1. Approve, edit, discard and undo routes.
2. Coordinator alarm for the undo window.
3. Reminder and escalation cron.

Creates: `apps/api/src/features/approval/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`, `apps/api/src/cron/index.ts`, `apps/api/src/objects/mailbox-coordinator/index.ts`; and the files listed in CR-056 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested on local D1, R2, KV, Queues and Durable Objects in the Workers pool, with the fake BuildBase deciding each caller's keys, the fake SMTP and IMAP servers, the fake model server behind a fake Workers AI binding (drafts only) and a fake clock; no mail host, model or outside service is reached. No Cloudflare resource, no environment variable (D-024), no screen (the composer is T-037's, so no screenshots). Files outside the lists, judgment calls and follow-ups are in CR-056.
- Step 1 (routes): `features/approval/http/`, registered as `/v1/drafts`: `GET /v1/drafts?threadId=`, `GET /v1/drafts/{id}`, `GET /v1/drafts/{id}/versions` (`threads.read_shared`, content through `authorizeContentRead`), `GET /v1/drafts/waiting` (`drafts.approve_shared`), and `POST .../approve`, `POST .../undo`, `PUT .../body` (edit), `POST .../rewrite` (drafting's `rewriteDraft`), `POST .../discard` (`drafts.approve`, then `access.ts`: a private mailbox's owner only; in a shared one its owner, or holders of `drafts.approve_shared`). `approve.ts` (approval row named by the `draft.approved` event id, one live approval per draft, the word difference from `diff.ts`, audit rows), `changes.ts` (edits stored as versions written by `person`; discard emits `draft.discarded`). `openapi.json` and `@ce/client` regenerated (nine operations); `docs/permissions.md` and the demo roles gain `drafts.approve` and `drafts.approve_shared`.
- Step 2 (coordinator alarm): `features/approval/hold/` (`ReplyHolds` in the object's storage, `HoldingAlarm` over the pacing alarm, `releaseHeld`); the coordinator's `holdReply` and `dropReply` and its alarm release due holds (`draft.released`); handlers `approval.reply_held` (`draft.approved`) and `approval.reply_sent` (`draft.released`, `send-reply.ts`: `send()` purpose `reply` with key `<draft id>:<version>`, In-Reply-To and References, Gmail's thread id, "Re:" subject; deferred, blocked, failed and newer-message outcomes). Tables `draft_approvals` and `draft_reminders` (migration `0013_approvals.sql`, generated and locked); five events v1 (topic `send`).
- Step 3 (reminders): `reminders.ts` and `working-hours.ts`; handler `approval.reminders_started` (`draft.created` with `needs_approval`); cron job `approval_reminders` every minute (APPROVAL_REMINDERS_PER_SWEEP, new constant) emits `draft.approval_reminded` after APPROVAL_REMINDER_WORKING_HOURS working hours and `draft.approval_escalated` after APPROVAL_ESCALATE_HOURS.
- Tests: `routes.test.ts`: `AC-F030-1 a private mailbox's drafts are approved by its owner only`, `AC-F030-1 a shared mailbox's drafts are approved by its owner, admins and reviewers, not other members`, `AC-F030-1 admins and reviewers list the shared drafts waiting for approval; members may not`, `AC-F030-1 reading needs the thread's mailbox to be readable`, `AC-F030-2 reads a thread's draft, approves it and undoes the approval`, `edits a draft into a new version, lists its versions and discards it`. `approval.test.ts` (Durable Object timer tests with `runDurableObjectAlarm`): `AC-F030-2 approval starts an UNDO_WINDOW_SECONDS timer on the coordinator, then the reply is sent in the thread`, `AC-F030-2 undo inside the window returns the draft to Needs approval and nothing is sent`, `AC-F030-2 undo after the window closed is refused, and the reply still goes`, `AC-F030-3 stores the edited-versus-drafted difference, the approver and the times of a sent reply`, `AC-F030-3 an approval with no edit stores an unchanged difference`, `refuses a stale version, a second approval and a draft that is not waiting`, `CL-EVENT-03 CL-EVENT-04 a redelivered release sends once; events keep the correlation and causation`. `outcomes.test.ts`: `AC-F029-4 the prospect wrote again inside the window: nothing is sent and the draft is outdated`, `a recipient suppressed inside the window discards the draft`, `AC-F030-4 a domain that stopped passing gives the draft back to Needs approval, with its reminders`, discard and edit refusals. `reminders.test.ts`: `AC-F030-4 reminds the approver after the working hours, then tells admins after APPROVAL_ESCALATE_HOURS`, `AC-F030-4 an approved draft leaves the schedule; one that stopped waiting is dropped when due`, `AC-F030-4 the reminder job runs every minute with the cron's other jobs`, `AC-F030-4 escalation comes first when the working hours outlast APPROVAL_ESCALATE_HOURS`, `AC-F030-4 counts only the send window's days and hours`. `diff.test.ts`: three `AC-F030-3` tests. `catalog.test.ts`: `CL-EVENT-01 CL-EVENT-02 registers the approval events at version 1 on the send topic, ids only`, `AC-F030-2 AC-F030-4 payloads take exactly the feature's reasons and no text`. E2e: `apps/app/e2e/approval.e2e.ts` `AC-F030-2 approval opens an UNDO_WINDOW_SECONDS window and undo returns the draft to Needs approval` (Playwright's signed-in context against the real API Worker, the fake BuildBase and the seeded demo; passes with `pnpm --filter @ce/app test:e2e`; the screen flow is T-037's, CR-056). Every criterion of F-030 (AC-F030-1 to AC-F030-4) has tests by id; F-030 is completed by T-037, and FEATURES.md ticks are left to a person.
- `pnpm verify` green (unit: core 88, adapters 152, app 79, testing 82, config 233, db 36, client 26, ui 54; Workers: api 640, db 11, testing 3; budgets API 467 of 3072 KB, app initial JS 219 of 250 KB). The full `pnpm test:e2e` suite was not re-run (no screen changed); the new approval e2e passes.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: UNDO_WINDOW_SECONDS, APPROVAL_REMINDER_WORKING_HOURS, APPROVAL_ESCALATE_HOURS, SEND_WINDOW_*, INBOX_PAGE_SIZE, DRAFT_BODY_MAX_CHARACTERS, RETRY_DELAYS_SECONDS and the new APPROVAL_REMINDERS_PER_SWEEP from `@ce/core/constants`. 04 pass: bodies, queries and params by the routes' zod schemas, event payloads and coordinator holds parsed with zod. 05 pass: AppError codes `approval.not_allowed`, `approval.not_waiting`, `approval.version_changed`, `approval.undo_closed`, `approval.body_invalid`, and retryable `approval.send_in_progress`, `approval.send_failed`. 06 pass: core logger; logs carry ids, statuses and codes, never text or addresses. 07 pass (largest new file under 300 lines; the coordinator's `index.ts` 299). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-056. 03 pass: routes, handlers and cron registries, the coordinator's alarm through its extension in `features/approval/hold/`. 04 pass: mail only through `send()`. 05 pass: D1 through scoped repositories; the reminder schedule is instance-wide like the domain rechecks. 06 pass: each state change and its event commit in one batch; a change that did not apply takes its event back before dispatch; handlers never call each other. 07 pass: the undo timer is the mailbox coordinator's alarm; the send runs in a queue handler. 08 pass: only additions (openapi diff adds nine operations, the catalog five events).
- CL-TEST: 01 pass (AC-F030-1 to AC-F030-4 named). 02 pass: fake BuildBase, fake mail servers, fake model server, fake clock, local bindings. 03 n/a (no adapter). 04 pass: every module of `features/approval/` runs in the Workers pool. 05 pass (none skipped; the changed tests only add the new tables, migration, handlers, paths and cron job to exact lists).
- CL-SEC: 01 pass: every route names its key (`threads.read_shared`, `drafts.approve`, `drafts.approve_shared`; the permissions doc test and the route-key test pass); no route here is sensitive enough for a recent sign-in. 02 pass: no secret anywhere; replies are sent with the vault's credentials through `send()`. 03 n/a (no webhook). 04 pass: draft text is returned as data and sent as plain text; `{{` refused. 05 pass: draft content follows the mailbox's visibility (`authorizeContentRead`, tested 404 and 403); an admin never approves a private mailbox's draft. 06 pass: no outside call.
- CL-UI: n/a, no screen in this task (T-037 builds the composer over these routes); strings, tokens and states are T-037's.
- Change requests: CR-056 raised (non-blocking).

### T-037 Inbox screens

**Status:** done

Kind: frontend. Size: L. Features: F-028, F-030. Depends on: T-034, T-036. Completes: F-028, F-030.

The three-pane inbox from design/screens/Main.dc.html: filters, thread list, thread with agent summary, composer with draft, company panel.

Steps:

1. Routes and components from @ce/ui only.
2. Saved views; search box with operators.
3. Approve, edit and undo in the composer.
4. Playwright inbox flow.

Creates: `apps/app/src/routes/inbox/**`

May edit: `apps/app/src/config/nav.ts`; and the files listed in CR-057 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-16: built against the typed client (`@ce/client`, no openapi change) and tested in jsdom with a scripted network and a stand-in WebSocket, and in Chromium against the real API Worker, the App Worker and the fake BuildBase with the demo seeded; no mail host, model or outside service is reached, and no approval made in a test or screenshot is ever sent (each is undone inside the window, or answered by the browser). No Cloudflare resource, no environment variable (D-024). Files outside the lists, judgment calls and follow-ups are in CR-057.
- Step 1 (routes and components): `apps/app/src/routes/inbox/` (`index.tsx`, `queries.ts`, `components/`): the three panes of design/screens/Main.dc.html from @ce/ui only (ListRow, FilterPill, SegmentedControl, Select, Notice, WhyDisclosure, Letter, LetterTextarea, EmptyState, Skeleton, Sheet, Dialog, toast) and the screen's own `inbox.css` (tokens only): the list with views (My inbox, Team, All), a mailbox picker, filter pills with the counters' counts, rows with the prospect, subject, time and label; the thread with its label picker (`pickThreadIntent`), the agent's summary and "Why ...?" (rule, person, or confidence against TRIAGE_CONFIDENCE_MIN, with the questions asked), the messages (earlier ones folded, the newest as a letter, text from R2); the context pane (a drawer below the desktop breakpoint; the list and thread stack on phones with a way back). Live updates (`use-live-updates.ts`): `issueLiveTicket`, the WebSocket, refresh on `thread.changed`, a new ticket on close 4001, reconnects along RETRY_DELAYS_SECONDS. The address bar holds view, filter, mailbox, search and the open thread. The demo seed now stores each demo message's raw copy in R2 (`packages/testing/src/seed/demo/raw-messages.ts`, written by `pnpm seed:demo`), so the reading pane shows real text.
- Step 2 (saved views and search): `saved-views.tsx` (open, save under a name, remove the open one: `listSavedViews`, `saveSavedView`, `removeSavedView`); `search-box.tsx` (`searchThreads`, the operators named under the box; a search looks through every label until a pill narrows it).
- Step 3 (approve, edit and undo in the composer): `composer.tsx` and its states: writing, Needs your input (failed checks in words, "Use my version"), Needs approval (Approve and send, Save edit, Make it shorter, Ask for a rewrite, Discard with confirmation; an edit is saved as a new version before approval), approved inside the undo window (`draft-held.tsx`: when it leaves, Undo) with the toast offering Undo while the window is open (`use-draft-actions.ts`), sending, sent with the edited-versus-drafted difference (`draft-diff.tsx`), discarded, none; what the draft relies on (`draft-sources.tsx`: each claim and its source, next step, unanswerable questions); a draft the member may not approve is read-only and says who can. Drafts that move on their own are read again every DRAFT_REFRESH_SECONDS (new constant).
- Step 4 (Playwright): `apps/app/e2e/inbox.e2e.ts`: `AC-F028-1 AC-F028-2 AC-F028-3 lists the demo's threads with counts, filters them and searches them`, `AC-F030-2 approves a draft in the composer, and Undo in the toast returns it to Needs approval`, `AC-F028-4 a label picked elsewhere reaches the open inbox over the live socket`, and `CL-UI-05 CL-UI-06 an open thread passes axe with no sideways scroll at {375,1280}px ({light,dark})`.
- Unit tests: `test/inbox.test.tsx`: `AC-F028-1 lists the threads you may read newest first, and pages to older ones`, `AC-F028-2 shows each filter's count from the counters, and narrows the list by label and view`, `AC-F028-3 searches subjects, people and text with operators, across every label`, `AC-F028-4 refreshes the list when the live socket says a thread changed, and renews its ticket on 4001`, `saves the view you see under a name, opens a saved view, and removes it`, `CL-UI-04 shows loading, the empty state, and a problem when the list cannot load`. `test/inbox-thread.test.tsx`: `shows the agent's read with why, the messages as letters, the draft and the company`, `picks the label of a reply that needs a look`, `CL-UI-04 says when no reply is drafted, and explains a thread that cannot be read`. `test/inbox-composer.test.tsx`: `AC-F030-1 a draft you may not approve is read-only and says who can`, `AC-F030-2 approving opens the undo window with Undo in the toast, and Undo returns the draft to Needs approval`, `AC-F030-2 the held reply's own Undo works too, and an edited draft is saved as a new version before approval`, `AC-F030-3 a sent reply shows when it went out and what was changed from the draft`, `a draft that failed its checks says which, and your version replaces it; rewrite and discard ask first`. `packages/testing/src/seed/demo/raw-messages.test.ts`: `T-037 stores each demo message's raw copy at the key its row names`. With T-034's and T-036's tests, every criterion of F-028 (AC-F028-1 to AC-F028-4) and F-030 (AC-F030-1 to AC-F030-4; AC-F030-4's reminders have no screen) is tested by id; T-037 completes both; FEATURES.md ticks are left to a person.
- Screenshots (D-024, `pnpm screenshots`, demo seeded): `docs/screenshots/inbox/` `{,list-,needs-input-,search-,approved-}{375,1280}-{light,dark}.png` (20 images: Priya's thread with its draft, the list, Daniel's draft that needs input, a search, and the composer just after approval with Undo); `docs/screenshots/navigation/menu-*` changed with the inbox behind the menu.
- `pnpm verify` green (unit: core 88, adapters 152, app 93, testing 83, config 233, db 36, client 26, ui 54; Workers: api 640, db 11, testing 3; budgets API 467 of 3072 KB, app initial JS 223 of 250 KB). `pnpm test:e2e`: client 3 and app 36 passed; ui 16 passed on a second run (its light-theme "return focus" check failed once, with no `packages/ui` change).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: UNDO_WINDOW_SECONDS, TRIAGE_CONFIDENCE_MIN, RETRY_DELAYS_SECONDS, DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS and the new DRAFT_REFRESH_SECONDS from `@ce/core/constants` (CONSTANTS.md and the module together). 04 pass: the address bar and live socket messages parsed with zod; API answers through the generated client. 05 pass: API failures shown as Notices with the API's code mapped to words and the reference; no thrown strings. 06 pass: no console, nothing logged. 07 pass (largest file 187 lines; one component per file; kebab-case). 08 pass. 09 pass (no dependency added).
- CL-ARCH: 01 pass (lint boundaries: the app imports @ce/ui, @ce/client, @ce/core constants and the BuildBase React SDK only). 02 pass with CR-057. 03 pass: a new route folder (file routing); no other screen edited. 04 to 07 n/a (no API code). 08 pass: no API change.
- CL-TEST: 01 pass (AC-F028-1 to AC-F028-4 and AC-F030-1 to AC-F030-3 named in unit and browser tests). 02 pass: scripted network and stand-in socket in jsdom; real API Worker with the fake BuildBase and local bindings in Chromium; no model or mail host. 03 n/a. 04 pass: `src/routes/inbox` 100% statements in its root files; components 87 to 100% lines; app total 94% lines (threshold 80). 05 pass (none skipped).
- CL-UI: 01 pass (lint design tokens; `inbox.css` uses tokens only). 02 pass: Letter typography only for message text, drafts and the composer's textarea and the prospect's quoted questions; no marker (no saved-source quote is shown). 03 pass: sentence case; buttons name their action (Approve and send, Save edit, Use my version, Discard draft); problems say what happened and what to do. 04 pass: loading, empty and problem states for the list, the thread and the draft (tests above). 05 pass: axe in jsdom tests and in Chromium at 375 and 1280 px in both themes, colour contrast included; every control labelled; real buttons, links, forms, `details`. 06 pass: e2e and the screenshots. 07 pass (lint; strings in `en.json`). 08 pass: data only through @ce/client hooks and its client (`useApiClient` for the paged list and the ticket); no fetch.
- CL-PERF: 01 pass (app initial JS 223 of 250 KB: the route's search check is kept apart from the data hooks). 02 n/a (no API change; T-034's Workers test holds the list's p95). 03 pass: the list pages by the API's `next` key (INBOX_PAGE_SIZE per page), counts come from the counters, the draft is polled only while it moves.
- Change requests: CR-057 raised (non-blocking).

### T-038 Notifications

**Status:** done

Kind: backend. Size: M. Features: F-031. Depends on: T-033. Completes: F-031.

BuildBase notification events for outreach moments, preferences, and the optional Slack incoming webhook.

Steps:

1. Notify module in the facade.
2. Handlers for the listed events.
3. Slack adapter (incoming webhook) stored in the vault.

Creates: `apps/api/src/features/notifications/**`, `packages/adapters/src/integrations/slack/**`

May edit: `apps/api/src/events/handlers/index.ts`, `packages/adapters/src/registry.ts`, `apps/api/src/platform/settings/registry.ts`; and the files listed in CR-058 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against the fake BuildBase (its notification route, reached through the global fetch with the service session, CR-009's assumed exchange) and a fake Slack webhook; no real BuildBase, Slack or other outside host is reached and nothing is sent to a person. No Cloudflare resource, no environment variable (D-024): the Slack webhook is entered through the API and kept in the workspace vault. Files outside the lists, judgment calls and follow-ups are in CR-058.
- Step 1 (notify module in the facade): `apps/api/src/platform/buildbase/notify.ts` (`createBuildBaseNotifier`, `notifierOf`): `send` posts `{ event, userId, data }` to `/api/v1/public/workspaces/{id}/notifications/send` as `notification.send` in `@buildbase/sdk` 1.2 does, parses BuildBase's answer with zod (bare or enveloped) and keeps the channels it used; `admins` (creator and `admin` role) and `workspaceOf` (an instance admin's first workspace). 401 forgets the service session and retries, 5xx or no answer retries, 403/404 is not sent (`not_reachable`).
- Step 2 (handlers): `apps/api/src/features/notifications/` (`handlers.ts`, `reply-notices.ts`, `mailbox-notices.ts`, `deliver.ts`, `facts.ts`, `marks.ts`, `deps.ts`, `kinds.ts`), registered in `src/events/handlers/index.ts`: `triage.completed` with `notify_owner` (interested reply, meeting request), `draft.created` (needs approval or input; not a person's rewrite), `draft.approval_reminded`, `draft.approval_escalated`, `credential.revoked`, `mailbox.paused` (bounce rate), `domain.failed`, `provider_app.broken`, `alert.raised`; each a BuildBase notification event of the same name with `title`, `message`, `link`; recipients the mailbox owner (admins when none is recorded), the approver, the workspace admins or the instance admins; admins never get a thread's subject. Each try emits `notification.sent` v1 (new, `packages/core/src/events/notification-catalog.ts`); KV delivery marks (WEBHOOK_OUT_MAX_HOURS) stop a retried event from notifying twice; an archived workspace is told nothing. `notificationHandler` lets the research task add `research_finished`.
- Step 3 (Slack): `packages/adapters/src/integrations/slack/` (manifest `slack-webhook`, kind `notifier` added to `registry.ts`, notices only; only `https://hooks.slack.com/services/...` or `hooks.slack-gov.com`; mrkdwn control characters escaped; refusals permanent, 429/5xx retried); `GET`/`PUT`/`DELETE /v1/notifications/slack` (`settings.read`; `settings.update` with a recent sign-in) keep the URL in the workspace vault as `notifications.slack_webhook_url`, answered masked only; interested replies in shared mailboxes are posted. openapi.json and the typed client regenerated.
- Tests: `reply-notices.test.ts`: `AC-F031-1 an interested reply tells the mailbox's owner through BuildBase, with a link to the thread`, `AC-F031-1 a meeting request is worded so; a reply triage does not flag tells nobody`, `AC-F031-1 a draft awaiting approval or needing input tells the owner; a person's own rewrite does not`, `AC-F031-1 an approval reminder goes to the approver; the escalation to the admins, without the subject`. `mailbox-notices.test.ts`: `AC-F031-1 a disconnected mailbox tells its owner to reconnect; a bounce pause tells them too, once`, `AC-F031-1 a failing sending domain tells the owners of its mailboxes, each once`, `AC-F031-1 a refused provider app tells the workspace's admins; an instance app the instance admins`, `AC-F031-1 an instance alert tells each instance admin, in a workspace they belong to`. `delivery.test.ts`: `AC-F031-2 sends BuildBase's notification event for the person, and records the channels BuildBase chose`, `AC-F031-1 a mailbox nobody owns has its notifications go to the workspace's admins`, `CL-EVENT-03 a redelivered event tells nobody twice; a retry after a failure part way sends only the rest`, `tells nobody about a workspace that was archived`, `AC-F031-1 a later feature sends its own notification, such as research finished, the same way`. `slack.test.ts`: `AC-F031-3 an admin saves the webhook in the vault; it is only ever answered masked`, `CL-SEC-01 CL-SEC-06 only settings.update may save it, and only a Slack webhook URL`, `AC-F031-3 an interested reply in a shared mailbox is posted to the webhook; a private one is not`, `AC-F031-3 a webhook Slack refuses is recorded as not sent; Slack being busy retries, and posts once`. `catalog.test.ts`: `CL-EVENT-01 ...`, `CL-EVENT-02 ...`. `platform/buildbase/notify.test.ts`: four `AC-F031-1`/`AC-F031-2` tests. `packages/adapters/src/integrations/slack/adapter.test.ts`: three `AC-F031-3` tests, `CL-SEC-04 escapes what a prospect wrote ...`, `CL-SEC-06 accepts only Slack's own webhook hosts over https`. AC-F031-2's preferences screen is BuildBase's, opened from the user menu (`apps/app/test/app.test.tsx`, "Open Notification preferences"). Research finished is tested through `notificationHandler` only: `research.completed` does not exist yet (CR-058). T-038 completes F-031; FEATURES.md's boxes are left to a person.
- `pnpm verify` green (unit: adapters 157, core 88, app 93, client 26, config 233, db 36, testing 83, ui 54; Workers: api 663, db 11, testing 3; budgets API 476 of 3072 KB, app initial JS 223 of 250 KB). No screen changed, so no e2e run or screenshots.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: WEBHOOK_OUT_MAX_HOURS and APPROVAL_ESCALATE_HOURS from `@ce/core/constants`; no new constant. 04 pass: event payloads, BuildBase's and Slack's answers, KV marks and the route body parsed with zod. 05 pass: AppError codes `slack.invalid_webhook`, `slack.refused`, retryable `slack.unavailable`, `dependency.unavailable`. 06 pass: core logger; logs carry the notification, channel and outcome only, never a URL, address or subject. 07 pass (largest new file 255 lines; `catalog.ts` at 300). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-058. 03 pass: handler registry lines, one route `register` line, one `registerAdapter` line. 04 pass: Slack is called only from `packages/adapters`; BuildBase only from `platform/buildbase`. 05 pass: reads through scoped repositories. 06 pass: `notification.sent` committed with the processed mark; handlers call no other handler. 07 n/a. 08 pass: only new paths and a new event.
- CL-TEST: 01 pass (AC-F031-1 to AC-F031-3 named). 02 pass: fake BuildBase, fake Slack, local D1 and KV. 03 pass: no shared notifier contract suite exists; the adapter has its own tests through the registry. 04 pass (verify's coverage thresholds). 05 pass.
- CL-SEC: 01 pass: routes declare `settings.read`/`settings.update`, save and remove need a recent sign-in. 02 pass: the webhook URL only in the vault, answered masked; tests use a made-up URL. 03 n/a (no inbound webhook). 04 pass: subjects escaped for Slack mrkdwn; BuildBase gets plain data. 05 pass: private mailboxes never reach Slack, admins never get a subject. 06 pass: BuildBase and Slack's own webhook hosts only (Slack is an allowed optional adapter, off until a URL is saved).
- Change requests: CR-058 raised (non-blocking).

### T-039 Sequence engine

**Status:** done

Kind: workflow. Size: L. Features: F-032. Depends on: T-030, T-033.

SequenceWorkflow per enrolment with send windows, pre-send checks, slots, render, send and waitForEvent between steps.

Steps:

1. Sequence, step and enrolment schemas with versions.
2. Workflow class and binding.
3. Event forwarding from triage to the enrolment's Workflow.
4. Manual enrolment by contact email (used before campaigns exist); an instance setting test_mode, for staging only, skips send windows and spacing for mailboxes flagged as test.
5. Handle `workspace.archived`: stop the workspace's sequences (no further step sends), and check `isWorkspaceActive(db, ws)` before enrolling or sending a step (AC-F012-2, CR-027).

Creates: `apps/api/src/workflows/sequence/**`, `apps/api/src/features/sequences/**`, `packages/db/src/schema/sequences.ts`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/platform/settings/registry.ts`; and the files listed in CR-059 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, R2, the mailbox coordinator and the Workflows runtime of `@cloudflare/vitest-plugin` (Miniflare), with the fake SMTP and IMAP servers from `@ce/testing` and a fake clock; no real mail host, BuildBase or Cloudflare account is reached. No Cloudflare resource was created and no environment variable added (D-024): the Workflow binding is in `wrangler.jsonc` (Cloudflare creates `coldmailer-staging-sequence` on the next deploy), and the send window and test mode are settings sections. Files outside the lists, judgment calls and follow-ups are in CR-059.
- Step 1 (schemas with versions): `packages/db/src/schema/sequences.ts` (`sequences` with its current `version`, `sequence_steps` per version and position, `enrollments` with status, pause and stop reasons, steps sent and the thread's Message-IDs, and the instance-wide `sequence_addresses` by address hash), one line in `schema/index.ts`, migration `0014_sequences.sql`. `features/sequences/definitions.ts`: an edit writes the next version's steps and moves the sequence; enrolments keep their version; a stale edit is `sequence.version_changed`.
- Step 2 (Workflow and binding): `apps/api/src/workflows/sequence/` (`SequenceWorkflow`, exported from `src/index.ts`, bound as `SEQUENCE_WORKFLOW` in both environments): one instance per enrolment, its id the enrolment's, started with the request's API origin (unsubscribe links, CR-049) and correlation id (AC-F006-1, CR-022). It loops: a durable check (`features/sequences/engine.ts` `checkEnrollment`) that reads the enrolment and either sends the next step with `send()` (which checks `usableMailbox`, `sendingAllowed` and suppression and takes the coordinator's slot) or answers how long to wait; then `waitForEvent` for the enrolment's wake event with that wait as timeout. Before each step: ended or archived (`isWorkspaceActive`) enrolments end, pauses wait, a stored reply holds it, a company stopped by a reply stops it, then the step delay and the send window in the prospect's time zone (`window.ts`, the workspace's `send_window` section). Refusals stop with their reason; pacing and retryable failures wait and retry with the same key `<enrolment>:<position>`; follow-ups reply in the first email's thread.
- Step 3 (event forwarding): handlers in `src/events/handlers/index.ts`: `message.received` holds the thread's enrolment and the sender's and company's (`sequences.reply_held`), `triage.completed` applies `stop_company`, `stop_contact` and `pause_contact` and lets held enrolments go on (`sequences.triage_applied`), `bounce.detected` (hard) stops the bounced enrolment, `contact.suppressed` stops the address's enrolments in every workspace, `credential.removed` pauses the mailbox's enrolments, `workspace.archived` stops the workspace's; each change commits with its `enrollment.*` event and then wakes the Workflow (`runs.ts`).
- Step 4 (manual enrolment and test mode): `POST /v1/sequences/{id}/enrollments` (email, name, mailbox, IANA time zone, slot values) plus `GET`/`POST /v1/sequences`, `GET`/`PUT /v1/sequences/{id}`, `GET /v1/sequences/{id}/enrollments` and `POST /v1/enrollments/{id}/stop`; reads need `resources.read`, changes `campaigns.launch` (docs/permissions.md). The instance setting `test_mode` (`enabled`, `mailboxIds`, off by default) skips the send window for the listed mailboxes; the spacing between sends stays, since the coordinator applies it inside `send()` (CR-059). openapi.json and the typed client regenerated.
- Step 5 (`workspace.archived`): `sequences.workspace_archived` stops every running enrolment; enrolling and each check ask `isWorkspaceActive` (enrolling through `usableMailbox`) first.
- Tests: `window.test.ts`: three `AC-F032-1` tests (New York, Berlin in winter and summer, Tokyo, weekends, a workspace's own window) and the time zone check. `engine.test.ts`: `AC-F032-1 each step waits until the next send window in the prospect's time zone`, `AC-F032-1 test mode skips the send window for the mailboxes it lists, and only those`, `AC-F032-3 a stored reply holds the next step before triage has run, and records why`, `AC-F032-3 a colleague's reply holds the company's other enrolments too`, `AC-F032-3 a suppressed address stops the run and records it as suppressed`, `AC-F032-3 a company stopped by a reply stops every other enrolment there`, `AC-F032-3 an unhealthy mailbox or a failing domain stops the run with its reason`, `AC-F012-2 an archived workspace's enrolments stop before any step`. `steps.test.ts`: `AC-F032-4 follow-ups reply in the first email's thread, and the enrolment completes`, `AC-F032-4 an edit creates a new version that new enrolments use; running ones keep theirs`, pacing, retries, `expired`, ended enrolments. `handlers.test.ts`: `AC-F032-2 a reply holds the enrolment and wakes its Workflow; the event carries the reply's ids` (with CL-EVENT-03 redelivery and CL-EVENT-04 ids), `AC-F032-2 triage stop_company stops everyone at the company before another step goes out`, `AC-F032-2 stop_contact stops only the contact; held colleagues go on`, `AC-F032-2 an unsubscribe reply stops the contact as unsubscribed`, two `AC-F032-2` out-of-office tests, automatic replies. `stop-handlers.test.ts`: `AC-F032-2 a hard bounce stops the enrolment whose step bounced; a soft one does not`, `AC-F023-3 a suppressed address stops every enrolment of it, in every workspace`, `AC-F018-4 removing a mailbox pauses its enrolments (no pool mailbox exists to move them to)`, `AC-F012-2 workspace.archived stops the workspace's sequences: no further step is sent`. `workflows/sequence/workflow.test.ts` (the real Workflow, introspected): `AC-F032-2 AC-F006-1 sends a step, waits for a reply with the step delay as timeout, and stops on it`. `run.test.ts`: the loop. `routes.test.ts`: `CL-SEC-01 reading needs resources.read; creating, editing and enrolling need campaigns.launch`, `AC-F032-4 an edit saves a new version; the old one stays readable; a stale edit answers 409`, `AC-F032-1 enrols a contact by address in the current version and starts its Workflow with the API origin`, `CL-SEC-05 refuses another member's private mailbox, a suppressed address and an unknown time zone`, invalid steps. `catalog.test.ts`: `CL-EVENT-01 CL-EVENT-02 ...`, `AC-F032-3 a stop records one of the engine's reasons, and no address or text`, `CL-EVENT-03 registers each handler ...`. AC-F032-5 (the 500-run simulation) is T-041's; T-073 completes F-032, so FEATURES.md's boxes are left to a person.
- `pnpm verify` green (unit: adapters 157, core 88, app 93, client 26, config 233, db 36, testing 83, ui 54; Workers: api 703, db 11, testing 3; budgets API 492 of 3072 KB, app initial JS 224 of 250 KB). The Workers run prints one `EnvironmentTeardownError` during another test file's teardown (not counted as a failure); the sequence and Workflow test files run alone print none. No screen changed, so no e2e run or screenshots.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: SEND_WINDOW_*, RETRY_DELAYS_SECONDS, TEMPLATE_MAX_CHARACTERS and the six new constants from `@ce/core/constants`. 04 pass: route bodies, params and queries, Workflow params, event payloads and settings parsed with zod. 05 pass: AppError codes `sequence.not_found`, `sequence.version_changed`, `sequence.enrollment_not_found`, `sequence.already_enrolled`, `sequence.address_suppressed`, `sequence.mailbox_not_allowed`, retryable `sequence.workflow_unavailable`; a wait's timeout is the one rejection the Workflow expects, and the next check follows it either way. 06 pass: core logger; logs carry ids, reasons and codes, never an address or text. 07 pass (largest new file 271 lines; `catalog.ts` at 300). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-059. 03 pass: one export and one binding for the Workflow, handler registry lines, two route `register` lines, two settings sections, one schema line. 04 pass: mail only through `send()` and the adapters. 05 pass: every query through scoped repositories (instance rows through `forInstance`). 06 pass: every enrolment change commits with its event; handlers call no other handler and wake Workflows after committing. 07 pass: long waits are the Workflow's; per-mailbox pacing stays in the coordinator through `send()`. 08 pass: new paths, fields and events only.
- CL-TEST: 01 pass (AC-F032-1 to AC-F032-4, AC-F023-3, AC-F018-4, AC-F012-2, AC-F006-1 named). 02 pass: fake mail servers, fake BuildBase, fake clock, local D1, R2, coordinator and Workflows. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass.
- CL-SEC: 01 pass: every route declares `resources.read` or `campaigns.launch`. 02 pass: no secret anywhere; addresses only in enrolment rows, the instance rows keep a hash. 03 n/a (no inbound webhook). 04 pass: slot values and the first email's subject are inserted as data, never read as templates. 05 pass: another member's private mailbox cannot be used; no mail is stored by this feature. 06 pass: no outside call besides the user's mail host through `send()`.
- CL-EVENT: 01 pass (`catalog.test.ts`). 02 pass: `enrollment.*` past tense, ids only. 03 pass: processed marks, and changes apply only to live enrolments; redelivery tested. 04 pass: changes carry the event's correlation id and its id as causation; the Workflow's sends carry the enrolment request's correlation id (tested). 05 pass: version 1 only.
- CL-DATA: 01 pass (new migration, locked). 02 pass: every new table has `workspace_id`, `created_at`, `updated_at` and an index starting with `workspace_id`. 03 pass: EXPLAIN QUERY PLAN: the sequence and enrolment lists use `sequences_workspace_id` and `enrollments_workspace_sequence`; the reply check `enrollments_workspace_address`, `enrollments_workspace_company`, `threads_workspace_origin` and `messages_workspace_thread`; the instance lookup `sequence_addresses_workspace_hash`; the company stop `enrollments_workspace_company`; the handlers' page walk `enrollments_workspace_status`. 04 pass: `seq_` and `enr_` ids. 05 pass: no message bodies in D1 (a step's template text is the sequence's own, as `templates` keeps it).
- Change requests: CR-059 raised (non-blocking).

### T-040 Sequence and mailbox screens

**Status:** done

Kind: frontend. Size: M. Features: F-032, F-022, F-018. Depends on: T-039, T-028. Completes: F-022, F-018.

Campaign sequence editor and the Mailboxes and domains screen from design/screens/Sequence.dc.html and Mailboxes.dc.html (tracking copy there is outdated: tracking is opt-in per D-011).

Steps:

1. Sequence editor with AI slots and sending rules.
2. Mailboxes table with caps, warm-up and health; reconnect flow.

Creates: `apps/app/src/routes/sequences/**`, `apps/app/src/routes/mailboxes/index/**`

May edit: `apps/app/src/config/nav.ts`; and the files listed in CR-060 item (1) (approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against the fake BuildBase, local D1 and the mailbox coordinators (Miniflare), and in Chromium against the real API and App Workers under `wrangler dev` with the demo seeded; no mail host, DNS, model or real BuildBase is reached and nothing is sent. No Cloudflare resource and no environment variable (D-024). Files outside the lists, judgment calls and follow-ups are in CR-060.
- Step 1 (sequence editor with AI slots and sending rules): `/sequences` (list, `routes/sequences/index.tsx`), `/sequences/new` and `/sequences/$id` (`routes/sequences/**`): the steps on the rail with the day each leaves, the wait, the first email's subject and each body in the Letter family, the slots each step uses as LetterSlot chips (AI slots marked), add and remove steps up to SEQUENCE_STEPS_MAX, problems said by field; saving an edit writes the next version (`saveSequenceVersion` with the edited version; a stale edit says so) and earlier versions are read only; beside them the sending rules: the workspace's `send_window` (shown and changed), the stop rules, tracking off (D-011) and the opt-out. Below: the enrolments with their state and why (held by a reply, out of office until a date, stopped and why, completed), steps sent of the version's, the version, the mailbox and last send; stopping one after asking; enrolling a contact by hand with mailbox, time zone and a value per slot. Campaigns opens `/sequences` until T-053 (AC-F015-5 keeps the design's navigation).
- Step 2 (mailboxes table with caps, warm-up and health; reconnect flow): `/mailboxes` (`routes/mailboxes/index.tsx` and `routes/mailboxes/index/**`): every mailbox with today's sends against today's cap (Meter), warm-up, bounces over BOUNCE_PAUSE_WINDOW_DAYS and one status (Healthy, Warming up, Paused for bounces, Reconnect needed, Degraded, Waiting for a new owner, Stopped); a Banner per mailbox to reconnect (to `/mailboxes/connect`) or paused for bounces (Resume, CR-045); members' private mailboxes as metadata for admins; the sending domains' checks with the link to `/mailboxes/domains` and the main domain (CR-041, CR-046, CR-058). New API (CR-060): `GET /v1/mailboxes/health` (`resources.read`) and `POST /v1/mailboxes/{id}/resume` (`mailboxes.connect`; its owner or an Owner or Admin) in `apps/api/src/features/mailbox-health/`. Also: the Gmail push endpoint (`pushEndpoint`) on the provider apps screen (CR-043), the Slack webhook in Settings, Notifications (CR-058), and nav entries with built screens link them directly (CR-057). openapi.json and the typed client regenerated. Demo: `team_mailboxes` (alex@ waiting to be reconnected, hello@ warming up) and `sequences` ("Agency finance leads" v2 with v1 kept, seven enrolments) writers.
- Tests: API (Workers): `features/mailbox-health/health.test.ts`: `AC-F021-2 shows today's sends against today's cap on the ramp, and the warmed cap`, `AC-F021-3 shows a mailbox the bounce rate paused, with its bounces`, `AC-F013-1 an admin knows of a member's private mailbox as metadata; another member does not`, `AC-F018-4 a mailbox waiting for its owner to reconnect shows Reconnect needed; a removed one is gone`, `AC-F021-3 its owner resumes a bounce-paused mailbox; the window starts over`, `CL-SEC-01 another member may not resume a shared mailbox; an admin may`, `CL-SEC-05 a mailbox of another workspace is not found`; `features/provider-apps/push-endpoint.test.ts`: `AC-F019-2 a Google app with a Pub/Sub topic shows where its subscription pushes`. App (jsdom): `test/mailboxes.test.tsx` (`AC-F021-2`, `AC-F021-3`, `AC-F018-1`, `AC-F013-1`, `AC-F022-1 AC-F022-3`, `CL-UI-04`, axe), `test/sequences.test.tsx` (`AC-F032-4` list, write v1, edit into v3, stale edit, earlier version; `AC-F032-1` send window; `AC-F015-5` Campaigns opens the sequences; `CL-UI-04`), `test/sequence-enrolments.test.tsx` (`AC-F032-2 AC-F032-3` states and why, `AC-F032-3` stop, `AC-F032-1` enrol by hand, `CL-UI-04`), `test/notification-settings.test.tsx` (`AC-F031-3`, `CL-SEC-01`, `AC-F019-2`). Browser: `e2e/sequences.e2e.ts` (`AC-F021-2 AC-F018-1`, `AC-F032-4`, `AC-F032-1`, four `CL-UI-05 CL-UI-06` axe and no sideways scroll at 375 and 1280 px in both themes). Demo: `sequences-writer.test.ts` (two T-040 tests). F-018's and F-022's other criteria were tested by T-023 and T-028 (AC-F018-1 to 4, AC-F022-1 to 4 each have named tests); T-040 completes F-018 and F-022; FEATURES.md's boxes are left to a person.
- Screenshots (D-024), light and dark at 375 and 1280 px: `docs/screenshots/mailboxes/` (`{375,1280}-{light,dark}.png` with a working day's sends filled in by the browser, CR-060, and `as-seeded-*`), `docs/screenshots/sequences/` (`list-*`, `{375,1280}-{light,dark}.png`, `version-1-*`, `new-*`), and `docs/screenshots/settings/` now showing Notifications; `pnpm screenshots` saved all 184 again.
- `pnpm verify` green (unit: adapters 157, core 88, app 114, client 26, config 233, db 36, testing 85, ui 54; Workers: api 711, db 11, testing 3; budgets API 495 of 3072 KB, app initial JS 227 of 250 KB; the Workers run prints the known `EnvironmentTeardownError` during teardown, not counted as a failure). `pnpm test:e2e` passed (ui 16, client 3, app 43).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: BOUNCE_PAUSE_WINDOW_DAYS, SEQUENCE_STEPS_MAX, SEQUENCE_STEP_DELAY_MAX_DAYS and the pacing constants from `@ce/core/constants`; no new constant. 04 pass: route params with zod; the coordinator's answers are its own parsed state; settings values read defensively. 05 pass: AppError `mailbox.resume_not_allowed` and `not_found`. 06 pass: core logger, ids only. 07 pass (largest new file under 300 lines). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass. 02 pass with CR-060. 03 pass: one route `register` line, routes and nav through their registries. 04 pass. 05 pass: scoped repository; pacing through the coordinator. 06 pass: the resume's `mailbox.resumed` is the coordinator's. 07 pass. 08 pass: new paths and one new field only.
- CL-TEST: 01 pass (criteria named above). 02 pass: fakes only, fake clock. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass; `permissions.test.ts`'s walk over every route got an explicit 30 s limit (it took 4.3 of the default 5 s idle and timed out under load; no assertion changed, CR-060 item 1 should list it).
- CL-UI: 01 pass (components and tokens only). 02 pass: Letter only for step bodies; no marker. 03 pass: sentence case; buttons name their action; problems say what happened and what to do. 04 pass: loading, empty and error states on every view (tests). 05 pass: axe in jsdom and Chromium, labels on every control. 06 pass: 375 and 1280 px, light and dark (e2e and screenshots). 07 pass: strings in en.json. 08 pass: `@ce/client` hooks only.
- Change requests: CR-060 raised (non-blocking).

### T-041 Stop-on-reply simulation

**Status:** done

Kind: test. Size: M. Features: F-032. Depends on: T-039.

500 simulated enrolments with replies injected at random times; no step may send after a stored reply.

Steps:

1. Simulation harness with fake clock and fake mailboxes.
2. Run a short version inside `pnpm verify` and the full 500 at the G1 gate.

Creates: `apps/api/test/simulations/stop-on-reply/**`

May edit: `apps/api/src/features/sequences/replies.ts`, `apps/api/src/features/sequences/handlers.ts` (CR-061, approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-TEST.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-16: built and run against local D1, R2 and the mailbox coordinators (Miniflare), sending through `send()` to the fake SMTP and IMAP servers of `@ce/testing` on the fake clock; no real mail host, model, BuildBase or Cloudflare account is reached and nothing is sent. No Cloudflare resource and no Worker environment variable (D-024): the run's size and seed are test bindings of the simulation's own Vitest config. Files outside the lists, the defect the simulation found, judgment calls and the gate's command are in CR-061.
- Step 1 (harness with fake clock and fake mailboxes): `apps/api/test/simulations/stop-on-reply/`: `world.ts` (provisioned workspaces of 50 enrolments, each with a three-step sequence (days 0, 2, 4) and one SMTP mailbox on a passing domain per four enrolments, starting on the ramp; prospects in companies of one to three colleagues in six time zones, all enrolled at a random hour of the week), `simulation.ts` (one timeline in time order drives every enrolment as `SequenceWorkflow` does: `checkEnrollment` with the Workflow's check count, waits ending at their timeout or when a handler wakes the enrolment; 60% of contacts reply, 40% of them exactly when their next step falls due and the rest at a uniform time up to 9 days after the first email; 80% of replies reach the `message.received` handler within 30 minutes, 85% are triaged within 2 days with a random person's-reply intent (`stop_company` or `stop_contact`), the rest wait for a person), `triage-rows.ts` (the `triage_results` row and `triage.completed` event as triage commits them), `queue.ts` (a heap; same-millisecond events in a seeded random order), `random.ts` (seeded mulberry32), `invariants.ts` (the rule) and `stored.ts` (the rule read back from stored rows and the fake mail host).
- The rule: no step to an enrolment after a reply from its own contact; no step to a colleague after a reply from their company until triage of that reply stopped only the replier. Checked twice: in event order from the run's records, and from storage alone (no step message stored after the contact's reply); every send is also matched to a stored step and to a message the fake mail host accepted. Non-vacuity is asserted (replies between steps, replies left untriaged, follow-ups sent, completions, wakes, and a contact who never replied misses a step only because a colleague did).
- Defect found and fixed (CR-061): seed 41 at 60 enrolments showed a contact whose own reply waited for a person getting steps 2 and 3 after a colleague's later reply was triaged `wrong_person`: the triage handler resumed every held enrolment and moved `repliesSeenAt` past the untriaged reply. `replies.ts` `settledThrough` and the handler's last step now let a held enrolment go on only when every other reply holding it is triaged and none of them stops it.
- Step 2 (short run in verify, full run at the gate): `stop-on-reply.test.ts` runs 60 enrolments (seed 41) inside `pnpm verify` (about 9 s); `pnpm --filter @ce/api test:simulation` (script added to `apps/api/package.json`, config `test/simulations/stop-on-reply/vitest.config.ts`) runs 500, with `SIMULATION_ENROLLMENTS` and `SIMULATION_SEED` from the shell. Full run on 2026-11-16, seed 41: passed in 72 s: 500 enrolments on 130 mailboxes in 10 workspaces, 1,023 steps sent (496 first, 350 second, 177 third), 286 replies (259 before the last step, 41 left untriaged), 3,489 checks, 683 wakes, 177 completed, 274 stopped, the rest held; no violation. Seeds 1, 2 and 3 at 150 also passed. The G1 gate runs it again (T-042).
- Tests: `stop-on-reply.test.ts`: `AC-F032-5 across 60 simulated enrolments with replies injected at random times, no step is sent after a reply was stored` (500 in the gate run). `held-replies.test.ts` (each failed before the fix): `AC-F032-5 a colleague's triage does not let a step go to a contact whose own reply waits for a person`, `AC-F032-5 a silent colleague stays held while an earlier reply at the company waits for triage`, `AC-F032-5 replies triaged in either order release a silent colleague exactly once both are`, `AC-F032-5 a stored decision to stop the company holds everyone before its handler has run`. `invariants.test.ts`: four `AC-F032-5` tests of the rule (own reply, untriaged or company-stopping colleague reply, released colleague, stored rows) and two of the seeded numbers and the timeline. T-039's sequence and Workflow tests pass unchanged. T-073 completes F-032, so FEATURES.md's boxes are left to a person.
- `pnpm verify` green (unit: adapters 157, core 88, app 114, client 26, config 233, db 36, testing 85, ui 54; Workers: api 722, db 11, testing 3; budgets API 496 of 3072 KB, app initial JS 227 of 250 KB). The Workers run prints the known `EnvironmentTeardownError` during teardown; on the first of two runs it surfaced once as an unhandled rejection attributed to `src/features/domains/recheck.test.ts` (all 722 tests passed) and failed the step; the second run was green. No screen changed, so no e2e run or screenshots.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the engine change reads SEQUENCES_PAGE_SIZE from `@ce/core/constants`; the simulation's model numbers are test parameters. 04 pass: the handler's payloads stay parsed with zod; the simulation's bindings are parsed with zod. 05 pass: no new error; the simulation throws only on its own broken state. 06 pass: core logger only; no address or text logged. 07 pass (largest new file 252 lines; `replies.ts` 105, `handlers.ts` 223). 08 pass. 09 pass (no dependency).
- CL-TEST: 01 pass (AC-F032-5 named in eleven tests). 02 pass: fake mail servers, fake BuildBase provisioning, fake clock, seeded randomness, local D1, R2 and coordinators. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass: no skip; no existing test changed.
- Change requests: CR-061 raised (non-blocking).

### T-073 Real mailbox round-trip harness

**Status:** done

Kind: test. Size: M. Features: F-025, F-032. Depends on: T-039, T-036, T-072. Completes: F-025, F-032.

A harness a person runs against staging with the two Google test users: send a sequence step, reply as the prospect, and check triage, stop-on-reply, drafting and the in-thread reply.

Steps:

1. scripts/e2e-real/roundtrip.mjs reading environment variables named in docs/staging.md; session via BuildBase token exchange for the test person.
2. Preconditions checked first: the sender mailbox is connected on staging (a person does this once) and test_mode is on.
3. Flow: create contact for TEST_PROSPECT_EMAIL, enrol in a two-step test sequence, read step 1 in the prospect inbox through the Gmail API, reply as the prospect, wait for the thread to show the reply labelled interested, step 2 cancelled and a draft ready, approve it, then confirm the reply lands in the same Gmail thread.
4. A --dry-run mode with fakes inside `pnpm verify`; the real run prints a report.

Creates: `scripts/e2e-real/**`

May edit: `package.json`, `docs/staging.md` (CR-062, approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-TEST.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-16: built and tested against the fakes only. The real run is for a person: it was NOT run against staging, Google or Gmail in this session, and no real email was sent. Its result belongs in T-042's evidence once a person has run `pnpm e2e:real`. Files outside the lists, judgment calls and what a person sets up first are in CR-062.
- Step 1: `scripts/e2e-real/roundtrip.mjs` (`pnpm e2e:real`, root `package.json`) reads the variables documented in docs/staging.md, "Real mailbox round trip" (`E2E_API_URL`, `TEST_SENDER_EMAIL`, `TEST_PROSPECT_EMAIL`, `TEST_PROSPECT_GOOGLE_CLIENT_ID`, `TEST_PROSPECT_GOOGLE_CLIENT_SECRET`, `TEST_PROSPECT_GOOGLE_REFRESH_TOKEN`; optional `E2E_SESSION_ID`, `E2E_SIGNIN_PORT`, `E2E_WORKSPACE_ID`, `E2E_WAIT_MINUTES`), parsed with zod, problems naming the variable, never its value. These belong to the person's shell, not the Workers (D-024 unchanged). Session: SDK 1.2 has no exchange for a named person (CR-009), so the harness uses `E2E_SESSION_ID` or BuildBase's hosted sign-in (`POST /api/v1/auth/request`, the fake's assumed shape) returned to 127.0.0.1 and swapped by the API's own `POST /v1/auth/verify`; only `lib/sign-in.mjs` changes once CR-009 is answered. API calls go through `@ce/client`'s generated operation table, so paths and shapes are the real routes.
- Step 2 (`lib/preconditions.mjs`), each a report line, any failure stops before anything is sent: API up and setup complete; signed in and workspace chosen; sender mailbox visible, Google, connected; not paused and under today's cap; `test_mode` on with the mailbox listed (`--enable-test-mode` turns it on with `instance_settings.update`); triage and drafting have a model that can run (Workers AI needs a binding or AI Gateway, which staging lacks today, CR-062); the prospect's Gmail answers as `TEST_PROSPECT_EMAIL` and differs from the sender.
- Step 3 (`lib/flow.mjs`, `lib/flow-gmail.mjs`, `lib/prospect-side.mjs`): creates a two-step sequence (step 2 one day later), enrols the prospect (which creates the contact), waits for step 1 to be sent, finds it in the prospect's Gmail (spam included), replies as the prospect with In-Reply-To in the same Gmail thread, waits for the thread to show the reply, triage `completed`/`interested`, the enrolment `stopped` (`replied` or `company_replied`) with 1 of 2 steps sent, a draft `needs_approval`, approves it, waits for the approval to be `sent`, and finds the answer in the prospect's Gmail thread replying to the prospect's reply. Delivery checks (they fail the result without stopping it): inbox not spam, one-click List-Unsubscribe, DKIM `h=` covers List-Unsubscribe and List-Unsubscribe-Post (CR-048), `dkim=pass`, and Gmail kept the Message-ID the API set (the answer's References name step 1 as received, CR-043). Each stage waits up to `E2E_WAIT_MINUTES` (default CATCHUP_SYNC_MINUTES), polling every DRAFT_REFRESH_SECONDS.
- Step 4: `--dry-run` runs the same harness code against the fake BuildBase and fake Google of `@ce/testing` (both test users are fake Gmail accounts) and a scripted stand-in for the staging API (`scripts/e2e-real/dry-run/`) on a fake clock; every request and answer of the stand-in is validated against `apps/api/openapi.json`, and a mismatch fails the run (`dry_run.contract`). It runs inside `pnpm verify`: root `test:workers` is now `turbo run test:workers && pnpm test:e2e-real` (Node's test runner over `scripts/e2e-real/test/`). The real run prints a report (`--json` for JSON) and exits 0 only when every check passed, 1 otherwise, 2 for a configuration problem.
- Tests (33, `scripts/e2e-real/test/`): `dry-run.test.mjs`: `T-073 runs the whole round trip against the fakes and passes every check` (the CLI, 24 of 24), `T-073 prints the same report as JSON with --json`, `T-073 refuses an unknown option`, `AC-F025-2 the prospect's reply, sent with In-Reply-To in step 1's Gmail thread, is stored in the thread step 1 started`, `AC-F032-3 the reply stops the enrolment before step 2: the prospect receives step 1 and the approved reply, nothing else`, `T-073 the prospect only ever emails the sender, and the sender only ever emails the prospect`. `scenarios.test.mjs`: each precondition failing stops the run with nothing sent (mailbox missing or needing reconnection, test mode off, no runnable model, another account's refresh token), `--enable-test-mode`, several workspaces without `E2E_WORKSPACE_ID`, `E2E_SESSION_ID` in place of the hosted page, wrong intent, needs_review, `AC-F032-3 an enrolment that keeps running after the reply fails the stop check once E2E_WAIT_MINUTES pass`, `E2E_WAIT_MINUTES`, an answer outside the thread, missing DKIM, a replaced Message-ID. `config.test.mjs`: variables, defaults, refusals, no value printed, and docs/staging.md lists exactly the variables read. `contract.test.mjs`: the schema check and the header helpers. F-025 and F-032: every criterion was already tested by T-031, T-039 and T-041 (AC-F025-1 to 4, AC-F032-1 to 5 named in tests); FEATURES.md's boxes are left to a person.
- `pnpm verify` green on 2026-11-16 (unit: adapters 157, core 88, app 114, client 26, config 233, db 36, testing 85, ui 54; Workers: api 726, db 11, testing 3; round trip 33; budgets API 496 of 3072 KB, app initial JS 227 of 250 KB). Three earlier runs failed only on 5-second timeouts in untouched tests under load (`@ce/client` generate, `@ce/ui` a11y, `@ce/testing` seed-demo script), each passing alone; the fourth run was green. No screen changed, so no e2e run or screenshots.
- CL-CODE: 01 pass (typecheck green; the harness is checked JavaScript (`// @ts-check`) outside any package's tsconfig, as `scripts/seed-demo.mjs`; no `any`). 02 pass (lint, no disables). 03 pass: waits read CATCHUP_SYNC_MINUTES, DRAFT_REFRESH_SECONDS and UNDO_WINDOW_SECONDS from `@ce/core/constants`; no new constant. 04 pass: env, Gmail, Google token and BuildBase answers parsed with zod; API answers through the typed client. 05 pass: AppError codes `e2e_real.*` (`lib/errors.mjs`); failures become report lines. 06 pass: no console, stdout/stderr only; addresses masked with `maskEmail`; no token, secret or body printed. 07 pass (largest file 286 lines, kebab-case). 08 pass. 09 pass: no runtime dependency; root dev-only `@ce/client`, `@ce/core`, `zod`.
- CL-TEST: 01 pass (AC-F025-2 and AC-F032-3 named; the rest already covered). 02 pass: fakes of `@ce/testing`, fake clock, no outside host (the dry run's router throws on any other host). 03 n/a (no adapter). 04 n/a (no package code changed). 05 pass: no skip; no existing test changed.
- Change requests: CR-062 raised (non-blocking); CR-009's status notes this task's dependency.

### T-042 Gate G1: send and receive

**Status:** done

Approved by the owner on 2026-11-16.

Kind: gate. Size: S. Features: F-017, F-018, F-019, F-020, F-021, F-022, F-023, F-024, F-025, F-026, F-027, F-028, F-029, F-030, F-031, F-032. Depends on: T-037, T-038, T-040, T-041, T-073, T-078.

Demo sending and receiving, then stop for human approval.

Steps:

1. Run CL-GATE and the stop-on-reply simulation.
2. A person runs `pnpm e2e:real` against staging before this task; summarise its result.
3. Write docs/gates/G1.md with the round-trip result and the steps a person repeats.

Creates: `docs/gates/G1.md`

May edit: only always-editable files

Checklists: CL-GATE.

Done when:

- [x] checklist passed
- [x] documented
- [x] human approved

Evidence:

- 2026-11-16: gate walked; `docs/gates/G1.md` written (what was built per task, the round-trip status and the steps a person runs, simulation and test results, staging checks, CL-GATE results, open change requests split into owner decisions before P2 and non-blocking, dashboard, console and Google Cloud actions, evaluation data needed, a demo on staging, screenshot folders, risks). Set to `in review`. "checklist passed" is left unticked because CL-GATE-02 and CL-GATE-03 are not fully met, step 2 has not been run, and the evaluation rests on synthetic data only (below). "human approved" is for a person.
- Dependencies: T-037, T-038, T-040, T-041, T-073 and T-078 are `done`, as is every other P1 task (23 in all).
- Step 1, simulation: `pnpm --filter @ce/api test:simulation` (500 enrolments, seed 41) passed in 95 s: 130 mailboxes in 10 workspaces, 963 steps sent (498 first, 318 second, 147 third), 312 replies (297 before the last step, 48 left untriaged), 163 out-of-office replies (27 over an untriaged reply), 3,639 checks, 943 wakes, 290 stopped, 147 completed, 0 violations (counts printed by a temporary copy of the test with the same seed, removed afterwards).
- Step 2, real round trip: NOT run. No person has run `pnpm e2e:real` against staging: `MASTER_KEY` is not set, first-run setup with real BuildBase has not been done and CR-009 is unanswered; no sender mailbox, Google provider app or test users exist on staging. This session did not run it and sent no email. Only the harness's dry run against the fakes has run (33 of 33, in `pnpm verify`).
- Evaluation: triage (163 of 165, 98.8%) and the draft checker (58 of 60, 96.7%) were measured only on synthetic sets in `data/eval/synthetic/` with keyword stand-ins in place of a model; `data/eval/triage/` and `data/eval/drafting/` do not exist. Under D-022 synthetic data can never satisfy a gate on its own, so G1 has no real-model evidence (CR-052, CR-054).
- CL-GATE: 01 pass with notes (all 23 P1 tasks `done`; no change request has a blocking status; owner decisions before P2 listed in G1.md, CR-009 first). 02 partly met: `TURBO_FORCE=true pnpm verify` green in 416 s (unit: adapters 157, core 88, app 114, client 26, config 234, db 36, testing 85, ui 54; Workers: api 729, db 11, testing 3, e2e-real dry run 33; budgets API 496 of 3072 KB, app initial JS 227 of 250 KB) and `pnpm test:e2e` green in 364 s (ui 16, client 3, app 43); not met: remote `main` still holds only T-001's scaffold and Workers Builds is not connected, so no Cloudflare build has run. 03 not run: the demo and the round trip need MASTER_KEY, real BuildBase and CR-009. 04 written for review (G1.md, "The real round trip" and "Demo on staging"). 05 pass: every P1 task naming CL-SEC (T-078, T-021 to T-023, T-025 to T-031, T-034, T-036, T-038, T-039) or CL-UI (T-021, T-023, T-028, T-032, T-036, T-037, T-040) has results in its evidence, none failed.
- Staging over HTTPS (2026-11-16): API `GET /health` 200 (setup `required`, `adminClaimed` false, vault `vault.master_key_missing`); `GET /config.json` 503 `config.not_configured` (expected before setup); `GET /v1/setup/status` 200 (`access: setup_code`, `vaultReady: false`); `GET /openapi.json` 200 and identical to `apps/api/openapi.json` (66 paths); CORS preflight from the app origin 204 with credentials. App `GET /config.json` 200 naming the API, `/` and `/setup` 200. Headless Chromium (Playwright 1.63.0): `/` (1280 px), `/setup` (375 px), `/inbox` (1280 px), `/sequences` (375 px) and `/mailboxes` (1280 px) land on `/setup` showing the checklist and the MASTER_KEY step, no page errors, no sideways scroll, requests only to the two Workers. P1 screens are shown by `docs/screenshots/` (provider-apps, mailbox-connect, sending-domains, unsubscribe, models, inbox, sequences, mailboxes).
- Nothing deployed, no Cloudflare resource changed, `CLF_ADMIN_TOKEN` not used, no secret or setup code read or written.
- 2026-11-16, approval: the owner approved G1 with the known gaps. Waived for G1: CL-GATE-02 (deploy through Workers Builds from the latest commit; `main` not yet updated), CL-GATE-03 and step 2 (the real `pnpm e2e:real` round trip, which needs MASTER_KEY, BuildBase setup and an answer to CR-009), and the D-022 rule that synthetic evaluation data cannot satisfy a gate (real data in data/eval/triage and data/eval/drafting is still owed). The owner also accepted the recommendations in docs/gates/G1.md for the open change requests, and chose for CR-049 that approved replies keep the daily cap and spacing but take the next free slot ahead of queued cold steps.

## P2 AI research (weeks 7-11), gate T-055

### T-043 Offers

**Status:** done

Kind: fullstack. Size: M. Features: F-033. Depends on: T-042. Completes: F-033.

Offer model, versioning, approved answers and an agent draft from a product URL.

Steps:

1. Schema and routes.
2. Offer editor screen.
3. Save-as-answer hook from the inbox composer.
4. Define the drafting layers offers own with `draftingSources.define` (offer facts, approved answers, pricing policy, product URL), so reply drafts can cite them (CR-054).

Creates: `apps/api/src/features/offers/**`, `packages/db/src/schema/offers.ts`, `apps/app/src/routes/offers/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `apps/app/src/routes/inbox/components/composer-actions.tsx`, `packages/testing/src/seed/demo/writers.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1 (Miniflare), the fake model server from `@ce/testing` behind a fake Workers AI binding, a fake product site in place of the agent's `fetch`, and in Chromium against the real API and App Workers under `wrangler dev` with the fake BuildBase and the demo seeded (the agent's request answered in the browser). No real host, page, model or BuildBase is reached. No Cloudflare resource and no environment variable (D-024). Files outside the lists, judgment calls and follow-ups are in CR-067.
- Step 1 (schema and routes): `packages/db/src/schema/offers.ts` (`offers`, `offer_versions`, `approved_answers`), one line in `schema/index.ts`, migration `0015_offers.sql` (locked). `apps/api/src/features/offers/`: create (version 1, ownership row `shared` in the same batch), save a new version against the edited one (stale edit 409 `offer.version_changed`), read any version, list; approved answers numbered per offer, removal kept; the agent (`draft.ts`, `page/`, prompt `prompts/offer-draft-v1.ts`, task `research`) reads only public https product pages (redirects checked, timeout and size caps, nothing stored) and quotes the text as untrusted; nothing is saved until a person saves. Routes `GET`/`POST /v1/offers`, `POST /v1/offers/draft`, `GET`/`PUT /v1/offers/{id}`, `POST /v1/offers/{id}/answers`, `DELETE /v1/offers/{id}/answers/{number}`; reads need `resources.read`, changes the new `offers.update` (docs/permissions.md). Eight OFFER constants. openapi.json and the typed client regenerated.
- Step 2 (offer editor screen): `/offers`, `/offers/new`, `/offers/$id` (`apps/app/src/routes/offers/**`): the list with the version and which offer reply drafts use; the editor (name, one-liner, product address, value props, proof points, pricing policy and whether prices may be named) saved as the next version, earlier versions read only; the agent beside it ("Draft from this page" fills the form; the person checks and saves); the approved answers, added and removed. The design has no Offers entry or icon and the navigation must match it, so Personas opens `/offers` until T-044 (`config/nav.ts`, CR-067).
- Step 3 (save-as-answer from the inbox composer): `routes/inbox/components/composer-actions.tsx` (`SaveAnswer`): once a reply was sent, "Save as an approved answer" saves the triage question and the sent text (both editable) to the offer reply drafts use, or one picked, naming the draft.
- Step 4 (drafting layers, CR-054): `features/offers/source.ts`, defined from the route registry with `draftingSources.define("offer", "offers", offerSource)`: the workspace's first offer at its current version (one-liner, value props, proof points, pricing policy, product URL, whether prices are published) and every approved answer, each with an id under the offer's (`<offer>/v<n>/<kind>/<i>`, `<offer>/answer/<n>`), so drafts cite them (F labels) and the checker matches product claims.
- Tests (Workers): `offers.test.ts`: `CL-SEC-01 reading needs resources.read; creating, editing and saving answers need offers.update`, `AC-F033-1 an offer is shared within the workspace: every member reads and edits it, no other workspace sees it`, `AC-F033-1 an edit saves a new version; earlier versions stay readable; a stale edit answers 409`, which offer drafts use, refused input. `draft.test.ts`: `AC-F033-2 the agent drafts an offer from the product URL; a person saves it` (fake model, usage row with `offers.draft.v1`), `CL-SEC-04 the page reaches the model as quoted data, without scripts, styles or markup`, `CL-SEC-06 reads only public https addresses, and checks every redirect the same way`, unreadable pages, `CL-AI-03 an answer that is not an offer is asked again once, then the draft fails and nothing is saved`. `answers.test.ts`: three `AC-F033-3` tests (saved from the inbox with its draft, foreign draft refused, removal) and OFFER_ANSWERS_MAX. `source.test.ts`: `AC-F033-3 CR-054 drafts read the current version's facts and every approved answer, with ids under the offer's`, `AC-F033-3 a product claim citing an approved answer passes the draft check; prices wait for published pricing`. `page/page.test.ts`: CL-SEC-06 and CL-SEC-04 unit tests. App (jsdom): `test/offers.test.tsx` (`AC-F015-5`, `CL-UI-04` x2, `AC-F033-2`, `AC-F033-1`, `AC-F033-3`, axe), `test/inbox-save-answer.test.tsx` (`AC-F033-3`, axe). Browser: `e2e/offers.e2e.ts` (`AC-F033-1`, `AC-F033-3`, `AC-F033-2`, four `CL-UI-05 CL-UI-06` axe with contrast and no sideways scroll at 375 and 1280 px in both themes). Demo: `offers-writer.test.ts` (InvoiceBot at version 2, version 1 kept, its approved answer). Every F-033 criterion has a named test; T-043 completes F-033, FEATURES.md's boxes are left to a person.
- Screenshots (D-024), light and dark at 375 and 1280 px: `docs/screenshots/offers/` (`list-*`, `{375,1280}-{light,dark}.png`, `version-1-*`, `new-*`, `new-drafted-*`) and `docs/screenshots/inbox/save-answer-*`; `pnpm screenshots` saved all 208 again. In the demo's save-answer shot the question starts empty because the demo's triage row for Priya lists no questions.
- `TURBO_FORCE=true pnpm verify` steps green (unit: adapters 157, core 88, app 123, client 26, config 234, db 36, testing 86, ui 54; Workers: api 755, db 11, testing 3; budgets API 505 of 3072 KB, app initial JS 229 of 250 KB). Lint ran with `--ignore-pattern ".claude/**"`: the root lint over `.` ran out of memory walking another session's gitignored worktree in `.claude/worktrees/` (not in the repository; the committed tree lints clean). `pnpm test:e2e` passed (ui 16, client 3, app 50).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: OFFERS_PAGE_SIZE and the seven OFFER_* constants, added to CONSTANTS.md and the constants module together. 04 pass: bodies, params and queries, the model's answer (`offerDraftSchema`) and the page's address parsed with zod or checked before use. 05 pass: AppError codes `offer.not_found`, `offer.version_changed`, `offer.answers_changed`, `offer.answers_full`, `offer.draft_not_found`, `offer.address_refused`, `offer.page_unreachable`, `offer.draft_failed`. 06 pass: no logging added; the runner records usage. 07 pass (largest new file under 300 lines; `screenshots.ts` and `seed.test.ts` at 300). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass. 02 pass with CR-067. 03 pass: one route `register` line, one `draftingSources.define` line, one schema line, one nav change, one demo writer line. 04 pass: models only through the runner; the page read is a plain `fetch` of the workspace's own site through a replaceable network, as the domain checks do. 05 pass: every query through `forWorkspace`; EXPLAIN QUERY PLAN below. 06 pass: no event (nothing reacts to offers yet; F-033 lists none). 07 n/a. 08 pass: new paths, fields and schemas only.
- CL-TEST: 01 pass (AC-F033-1 to 3 named). 02 pass: fake model server, fake site, fake BuildBase, local D1. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass; `app.test.tsx` now checks Personas' href as `/offers` and clicks Results for the placeholder, as strict as before.
- CL-SEC: 01 pass: every route declares `resources.read` or `offers.update`. 02 pass: no secret. 03 n/a (no webhook). 04 pass: the page's text is quoted with `quoteUntrusted`, scripts, styles and comments removed, the model has no tools, its answer is only a form the person reviews; React escapes every value. 05 pass: offers are workspace-scoped; a draft named by an answer must be in the workspace; no mail stored. 06 pass: outside calls only to the workspace's own public https product page and the model layer; private names, IP addresses, ports and credentials refused before any fetch.
- CL-UI: 01 pass (tokens only). 02 pass: no Letter or marker on these screens. 03 pass: sentence case; buttons name their action; problems say what happened and what to do. 04 pass: loading, empty and error states (tests). 05 pass: axe in jsdom and Chromium, labels on every control, icon buttons labelled. 06 pass: 375 and 1280 px, light and dark (e2e and screenshots). 07 pass. 08 pass: `@ce/client` hooks only.
- CL-DATA: 01 pass (new migration, locked). 02 pass: each table has `workspace_id`, `created_at`, `updated_at` and an index starting with `workspace_id`. 03 pass: EXPLAIN QUERY PLAN: the list uses `offers_workspace_id`, the drafts' offer `offers_workspace_id`, versions `offer_versions_workspace_offer_version`, answers `approved_answers_workspace_offer_number`. 04 pass: `ofr_` ids; versions and answers keyed by offer and number. 05 pass: short texts only, capped by OFFER_TEXT_MAX_CHARACTERS; no page stored.
- Change requests: CR-067 raised (non-blocking).

### T-044 Personas

**Status:** done

Kind: fullstack. Size: M. Features: F-034. Depends on: T-043.

Persona model with immutable versions and scopes, routes and the persona editor.

Steps:

1. Schema with why-notes per field.
2. Editor screen from design/screens/Persona.dc.html.

Creates: `apps/api/src/features/personas/**`, `packages/db/src/schema/personas.ts`, `apps/app/src/routes/personas/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `packages/testing/src/seed/demo/writers.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1 (Miniflare), the fake BuildBase, and in Chromium against the real API and App Workers under `wrangler dev` with the demo seeded. No model, page, real host or BuildBase is reached (the persona builder agent is T-045's). No Cloudflare resource and no environment variable (D-024). Files outside the lists, judgment calls and follow-ups are in CR-068.
- Step 1 (schema with why-notes per field): `packages/db/src/schema/personas.ts` (`personas`, `persona_versions`), one line in `schema/index.ts`, migration `0016_personas.sql` (locked). Each version holds titles, seniority, company filters (industries, staff range, locations), buying signals, keywords, negative keywords, pains, disqualifiers ("Skip when") and research settings (pages to read, page budget up to RESEARCH_MAX_PAGES, fit threshold out of FIT_SCORE_MAX), each with its why note. `apps/api/src/features/personas/`: create (version 1, ownership row personal or shared in the same batch), save a new version against the edited one (stale edit 409 `persona.version_changed`), read any version, list the visible ones; the offer must be the workspace's (422 `persona.offer_not_found`); someone who may not see a persona gets 404 `persona.not_found`. Routes `GET`/`POST /v1/personas`, `GET`/`PUT /v1/personas/{id}`; reads need `resources.read`, changes `offers.update` (docs/permissions.md, CR-068); sharing is the existing `PUT /v1/resources/persona/{id}/scope`. Four constants (PERSONA_TEXT_MAX_CHARACTERS, PERSONA_WHY_MAX_CHARACTERS, PERSONA_LIST_ITEMS_MAX, FIT_SCORE_MAX). openapi.json and the typed client regenerated.
- Step 2 (editor screen from design/screens/Persona.dc.html): `/personas`, `/personas/new`, `/personas/$id` (`apps/app/src/routes/personas/**`): the list (offer, version, who sees it, "Your offers"); the editor with the name, the offer and "Save version N" on top, then each part in two columns that wrap to one, each with its why note; who sees it with Share / Make it personal for the owner; earlier versions read only. Personas in the navigation opens `/personas` (`config/nav.ts`); each persona links its offer (`/offers/$id`). The design's agent chat (T-045), sample companies (T-052) and "Start from a template" (T-046) are left to their tasks.
- Tests (Workers): `personas.test.ts`: `CL-SEC-01 reading needs resources.read; creating and saving versions need offers.update`, `AC-F034-1 a persona holds titles, seniority, company filters, signals, keywords, negatives, pains, disqualifiers and research settings, each with a why note`, `AC-F034-1 a blank why note is kept as none; research takes the default page budget and fit threshold`, `AC-F034-2 an edit saves a new version; a saved version never changes; a stale edit answers 409`, the offer check, refused input. `visibility.test.ts`: `AC-F034-4 a personal persona is visible only to its owner unless shared`, `AC-F034-4 a persona created shared is seen by the whole workspace and by no other`, `AC-F034-4 only the owner may share or un-share a persona`. App (jsdom): `test/personas.test.tsx` (`AC-F015-5`, `CL-UI-04` x3, `AC-F034-1` x2, `AC-F034-2`, `AC-F034-4` x2, axe). Browser: `e2e/personas.e2e.ts` (`AC-F034-1`, `AC-F034-2`, `AC-F034-4`, four `CL-UI-05 CL-UI-06` axe with no sideways scroll at 375 and 1280 px in both themes). Demo: `personas-writer.test.ts` (version 3, versions 1 and 2 kept, every why note). AC-F034-3 (the builder agent) is T-045's; T-045 completes F-034.
- Screenshots (D-024), light and dark at 375 and 1280 px: `docs/screenshots/personas/` (`list-*`, `{375,1280}-{light,dark}.png`, `version-1-*`, `new-*`); `pnpm screenshots` saved all 224 again (other screens' images changed only by dates and rendering).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 157, core 88, app 132, client 26, config 234, db 36, testing 89, ui 54; Workers: api 769, db 11, testing 3; budgets API 510 of 3072 KB, app initial JS 231 of 250 KB). `pnpm test:e2e` passed (ui 16, client 3, app 57).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the four constants added to CONSTANTS.md and the constants module together; the demo's staff range is data, named so. 04 pass: bodies, params and queries parsed with zod (strict objects, ranges, enum seniority). 05 pass: AppError codes `persona.not_found`, `persona.version_changed`, `persona.offer_not_found`. 06 pass: no logging added. 07 pass (largest new file under 300 lines; `screenshots.ts` and `seed.test.ts` at 300). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass. 02 pass with CR-068. 03 pass: one route `register` line, one schema line, one nav change, one demo writer line; visibility through the ownership feature's exports. 04 n/a (no outside call). 05 pass: every query through `forWorkspace`; EXPLAIN QUERY PLAN below. 06 pass: no event (F-034 lists none; nothing reacts to personas yet). 07 n/a. 08 pass: new paths, fields and schemas only.
- CL-TEST: 01 pass (AC-F034-1, 2, 4 named; AC-F034-3 is T-045's). 02 pass: fake BuildBase, local D1, no outside call. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass; `app.test.tsx`, `offers.test.tsx` and `offers.e2e.ts` changed only where Personas no longer opens the offers, as strict as before.
- CL-SEC: 01 pass: every route declares `resources.read` or `offers.update`. 02 pass: no secret. 03 n/a. 04 pass: React escapes every value; no untrusted page or model output here. 05 pass: personas are workspace-scoped; a personal one answers 404 to anyone but its owner, in reads, edits and lists. 06 pass: no outside call.
- CL-UI: 01 pass (tokens only). 02 pass: no Letter or marker on these screens. 03 pass: sentence case; buttons name their action; problems say what happened and what to do. 04 pass: loading, empty and error states (tests). 05 pass: axe in jsdom and Chromium, a label on every control, icon buttons labelled. 06 pass: 375 and 1280 px, light and dark (e2e and screenshots). 07 pass. 08 pass: `@ce/client` hooks only.
- CL-DATA: 01 pass (new migration, locked). 02 pass: both tables have `workspace_id`, `created_at`, `updated_at` and an index starting with `workspace_id`. 03 pass: EXPLAIN QUERY PLAN: the list pages `resource_scopes_workspace_type`, then reads personas by id through `personas_workspace_id` and offer names by primary key; versions through `persona_versions_workspace_persona_version`. 04 pass: `prs_` ids; versions keyed by persona and number. 05 pass: short texts only, capped by the PERSONA_* constants.
- Change requests: CR-068 raised (non-blocking).

### T-045 Persona builder agent

**Status:** done

Kind: ai. Size: L. Features: F-034. Depends on: T-044. Completes: F-034.

Chat agent on the Agents SDK with tools to read a site through Browser Run and update the persona draft.

Steps:

1. Agent class, tools and binding.
2. Chat panel beside the persona editor.
3. Untrusted-content handling for fetched pages.
4. Call the model through `createModelRunner(modelsContextFor(env))` with the task, prompt version and scope, and pass fetched pages through `quoteUntrusted` (CR-051).

Creates: `apps/api/src/agents/persona-builder/**`, `apps/app/src/routes/personas/components/agent-chat/**`

May edit: `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1 (Miniflare), the Agents SDK's Durable Object in the Workers pool, the fake model server from `@ce/testing` behind a fake Workers AI binding, the new fake Browser Run binding (`@ce/testing/browser`) and the offers' fake product site, and in Chromium against the real API and App Workers under `wrangler dev` with the fake BuildBase and the demo seeded (the agent's message answered in the browser). No browser, real host, model or BuildBase is reached. No Cloudflare resource and no environment variable (D-024); Cloudflare creates the agent's namespace (migration `v3`) on the next deploy, and Browser Run is a binding of the deployed `staging` environment only. `agents` ~0.32.0 (D-018) added to `apps/api/package.json`. Files outside the lists, judgment calls and follow-ups are in CR-069.
- Step 1 (agent class, tools and binding): `apps/api/src/agents/persona-builder/`: `PersonaBuilder extends Agent` (Agents SDK), exported from `src/index.ts`, binding `PERSONA_BUILDER` and migration tag `v3` in every environment of `wrangler.jsonc`, one agent per person, workspace and persona (or `new`, `client.ts`); its state is the conversation (at most PERSONA_AGENT_MESSAGES_MAX messages: the person's words and the agent's replies, never a page's text) and the draft. Each message runs one turn (`turn.ts`) with two tools: `read_pages` (`tools/read-pages.ts`: Browser Run's `content` quick action on the `BROWSER` binding, `staging` only; the Worker's own `fetch` through the offer agent's reader without it) and `update_draft` (`tools/update-draft.ts`: the changed parts, checked against the personas API's limits, laid over the draft; the offer stays the person's). Routes in `http/`, registered at `/v1/personas`: `GET /v1/personas/{id}/agent` (`resources.read`), `POST /v1/personas/{id}/agent/messages` and `DELETE /v1/personas/{id}/agent` (`offers.update`), `{id}` a persona the person may see or `new`; the agent never saves a version. Seven PERSONA_AGENT_* constants; error codes `persona_agent.reply_failed` and `persona_agent.busy`. openapi.json and the typed client regenerated.
- Step 2 (chat panel beside the persona editor): `apps/app/src/routes/personas/components/agent-chat/`: the chat (design/screens/Persona.dc.html's left pane: "Persona agent", the messages, the pages read with links, the parts changed, Send and Start over) beside the editor on `/personas/$id` and `/personas/new`, wrapping above it on narrow screens; each message carries the persona as the editor holds it; the agent's draft fills the editor (`proposal`), and the person saves it as the next version (or version 1) with the existing routes.
- Step 3 (untrusted content): pages are read only on a site the person named in their own messages or the offer's product site, over public https (the offer agent's `isReadableAddress`: no credentials, ports, IP addresses or private names), at most PERSONA_AGENT_PAGES_PER_MESSAGE per message, each within PERSONA_AGENT_PAGE_TIMEOUT_SECONDS and PERSONA_AGENT_PAGE_MAX_CHARACTERS, images, media, fonts and styles not loaded; a page whose redirects leave its site is dropped; scripts, styles, markup and comments removed (`pageText`), the text cut to PERSONA_AGENT_PAGE_TEXT_MAX_CHARACTERS; nothing of a page is stored. The call that has the pages offers no tool to read more, and the draft it changes is only a proposal a person checks and saves; the app shows every agent text as text.
- Step 4 (model runner, CR-051): `createModelRunner(modelsContextFor(env))` with task `research`, prompt `personas.builder.v1` (`prompts/persona-builder-v1.ts`), scope `{ memberId }`; pages passed through `quoteUntrusted` with `UNTRUSTED_TEXT_RULE`.
- Tests (Workers): `agent.test.ts`: `CL-SEC-01 reading the conversation needs resources.read; talking and starting over need offers.update`, `AC-F034-3 the agent reads the product's pages through Browser Run and updates the persona draft` (usage rows with `personas.builder.v1`, nothing saved), `AC-F034-3 a person saves the agent's draft as the persona's next version`, `CL-SEC-04 CL-AI-04 pages reach the model quoted as untrusted data, in a call with no tool to read more`, `CL-SEC-06 reads only public https pages on the product's site or a site the person named`, `AC-F034-3 asks again once for an answer that is not a turn, then fails and keeps the conversation as it was` (CL-AI-03), `AC-F034-4 each person has their own conversation, and a personal persona's agent answers 404 to anyone else`, refused input. `fallback.test.ts`: `AC-F034-3 reads the product's page with the Worker's fetch when the Worker has no BROWSER binding`. `tools/read-pages.test.ts` (three `CL-SEC-06`, one `AC-F034-3`), `tools/update-draft.test.ts` (two `AC-F034-3`, `CL-AI-03`). `packages/testing/test/browser-run.test.ts`. App (jsdom): `test/persona-agent.test.tsx` (three `AC-F034-3`, `CL-UI-04`, axe). Browser: `e2e/personas.e2e.ts` `AC-F034-3 chats with the persona agent, and saves its draft as the next version` (the "Playwright chat to saved version" of F-034), and the four `CL-UI-05 CL-UI-06` axe runs with no sideways scroll at 375 and 1280 px in both themes now include the chat. Every F-034 criterion has a named test (AC-F034-1, 2 and 4 from T-044); T-045 completes F-034, FEATURES.md's boxes are left to a person.
- Screenshots (D-024), light and dark at 375 and 1280 px: `docs/screenshots/personas/agent-{375,1280}-{light,dark}.png` (the agent's answer, the page it read, and its change in Skip when), and the other persona screens with the chat beside the editor (`{375,1280}-{light,dark}.png`, `new-*`); `pnpm screenshots` saved all 228 again (other screens' images changed only by dates and rendering).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 157, core 88, app 136, client 26, config 234, db 36, testing 91, ui 54; Workers: api 785, db 11, testing 3; budgets API 835 of 3072 KB (the Agents SDK), app initial JS 231 of 250 KB). `pnpm test:e2e` passed (ui 16, client 3, app 58).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: seven PERSONA_AGENT_* constants added to CONSTANTS.md and the constants module together. 04 pass: bodies and params parsed with zod; what crosses into the agent parsed there (`sendInputSchema`); the model's answers (`firstAnswerSchema`, `afterPagesAnswerSchema`) and Browser Run's answer parsed. 05 pass: AppError codes; a failure crosses the RPC boundary as its code and is raised again by the route; an unexpected one is logged by code. 06 pass: core logger only, codes only. 07 pass (largest new file under 300 lines). 08 pass. 09 pass: `agents` is on D-018's list.
- CL-ARCH: 01 pass. 02 pass with CR-069. 03 pass: one route `register` line, one Durable Object export and its bindings; the editor takes the agent's draft through two optional props. 04 pass: models only through the runner; Browser Run through the Worker's binding, the fallback through the offers' replaceable network. 05 pass: D1 only through `forWorkspace` (visibility, offers, usage). 06 pass: no event (F-034 lists none). 07 n/a (chat agent on a Durable Object, as docs/ARCHITECTURE.md places it). 08 pass: new paths, fields and schemas only.
- CL-TEST: 01 pass (AC-F034-3 named; AC-F034-1, 2, 4 by T-044, and AC-F034-4 again for the agent). 02 pass: fake model server, fake Browser Run, fake site, fake BuildBase, local D1, fake clock. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass; `openapi.test.ts`, `test/fixtures/personas.ts` and `personas.e2e.ts` only gained entries, as strict as before.
- CL-AI: 01 pass: `createModelRunner(modelsContextFor(env))` only. 02 pass: `prompts/persona-builder-v1.ts`, version `personas.builder.v1` recorded on each call (test). 03 pass: answers validated by the runner, asked again once, then `persona_agent.reply_failed` (test). 04 pass: pages quoted with `quoteUntrusted`, in a call with no `read` tool (test). 05 n/a: the agent is neither a classifier nor a checker. 06 pass: usage recorded per call and the spend cap checked by the runner (test reads the usage rows).
- CL-SEC: 01 pass: every route declares `resources.read` or `offers.update`. 02 pass: no secret; the agent's vault key is the Worker's MASTER_KEY. 03 n/a. 04 pass: page text and model output are data: quoted, never followed, a draft for a person, escaped by React. 05 pass: conversations are per person; a personal persona's agent answers 404 to others; no mail involved. 06 pass: outside calls only through Browser Run (Cloudflare) or the Worker's fetch to the product's or a named site's public https pages.
- CL-UI: 01 pass (tokens only). 02 pass: no Letter or marker. 03 pass: sentence case; buttons name their action; problems say what happened and what to do. 04 pass: loading, empty and error states (tests). 05 pass: axe in jsdom and Chromium, a label on every control. 06 pass: 375 and 1280 px, light and dark (e2e and screenshots). 07 pass. 08 pass: `@ce/client` hooks only.
- Change requests: CR-069 raised (non-blocking).

### T-046 Shared template library

**Status:** done

Kind: backend. Size: S. Features: F-035. Depends on: T-044. Completes: F-035.

Read persona and sequence templates from BuildBase Collections and copy them into workspaces.

Steps:

1. Collections client in the facade with caching.
2. Start-from-template routes.

Creates: `apps/api/src/features/templates-library/**`

May edit: `apps/api/src/http/routes/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1 and KV (Miniflare) and the fake BuildBase from `@ce/testing` (its Collections routes, reached through the global fetch with the org API token; workspaces provisioned by signed webhooks and every key decided by the fake). No real host or BuildBase is reached. No Cloudflare resource, no dependency (the SDK's `@buildbase/sdk/server` was already allowed in the facade) and no environment variable (D-024): the collection slugs are fixed in code and the cache is the existing `CACHE` namespace. No screen (backend task). Files outside the lists, judgment calls and follow-ups are in CR-070.
- Step 1 (Collections client in the facade with caching): `apps/api/src/platform/buildbase/collections.ts` (`createCollectionsReader`, `collectionsOf`, exported from the facade's `index.ts`): the SDK's `createServerClient` with the org API token (CR-065), cached with the SDK's `kvCache` on `CACHE` under `buildbase-collections:<orgId>:`, fresh for BuildBase's max-age or TEMPLATE_LIBRARY_CACHE_SECONDS, revalidated by ETag, the last good copy served while BuildBase is down; a missing collection is empty; 401/403 `buildbase.api_token_refused`, no answer `dependency.unavailable`; records parsed with zod. `apps/api/src/features/templates-library/`: `model.ts` (collections `persona-templates` and `sequence-templates`; record fields `name`, `description`, `industry`, `content` as an object or JSON text, checked with the personas' and sequences' own schemas, empty persona parts and follow-up subjects filled in), `library.ts` (lists at most TEMPLATE_LIBRARY_ITEMS_MAX per kind, filters by industry (the playbooks), counts and logs records that fail their check; finds one by id: 404 `template_library.not_found`, 422 `template_library.template_invalid` with field paths only). Two constants (TEMPLATE_LIBRARY_CACHE_SECONDS, TEMPLATE_LIBRARY_ITEMS_MAX).
- Step 2 (start-from-template routes): `start.ts` and `http/`, registered at `/v1/template-library` (one line): `GET /personas` and `GET /sequences` (`resources.read`; `?industry=`; answer the templates, the industries on offer and how many were left out); `POST /personas/{id}/start` (`offers.update`, body `{ name?, offerId? }`) copies the template through `createPersona` as a personal persona of the caller at version 1 (an offer must be the workspace's: 422 `persona.offer_not_found`); `POST /sequences/{id}/start` (`campaigns.launch`, body `{ name? }`) copies it through `createSequence` as a new sequence at version 1 created by the caller. openapi.json and the typed client regenerated; docs/permissions.md lists the routes.
- Tests (Workers): `templates-library.test.ts`: `CL-SEC-01 listing needs resources.read; starting a persona needs offers.update, a sequence campaigns.launch`, `AC-F035-1 lists the persona and sequence templates read from BuildBase Collections with the org API token`, `AC-F035-1 caches the templates: later reads, from any workspace, do not ask BuildBase again`, `AC-F035-1 an industry's playbook: only its templates, matched without case`, `AC-F035-1 a template that fails its check is left out and counted; starting from it answers 422`, `AC-F035-1 a library BuildBase has no collection for is empty`, `AC-F035-2 starting from a persona template copies it into the workspace as a new personal persona` (a colleague gets 404 until it is shared; the template is unchanged), `AC-F035-2 a persona copy may name an offer of the workspace, and no other`, `AC-F035-2 starting from a sequence template copies it into the workspace as a new sequence of the starter`, `AC-F035-2 nothing is copied when the template is missing or the request is refused`. `collections.test.ts` (the facade's client): `AC-F035-1` reads with the org API token, caches in KV per organisation, serves the last good copy while BuildBase is unreachable, a missing collection is empty, refusals and no answer mapped; `CL-CODE-04` records parsed, unreadable and archived ones left out. `library.test.ts`: three `AC-F035-1` (content as object or JSON with empty parts filled, the personas' and sequences' checks, TEMPLATE_LIBRARY_ITEMS_MAX). Every F-035 criterion has a named test; T-046 completes F-035, FEATURES.md's boxes are left to a person.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 157, core 88, app 136, client 26, config 234, db 36, testing 91, ui 54; Workers: api 804, db 11, testing 3; budgets API 850 of 3072 KB, app initial JS 231 of 250 KB). No UI changed, so no e2e run or screenshots.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: TEMPLATE_LIBRARY_CACHE_SECONDS and TEMPLATE_LIBRARY_ITEMS_MAX added to CONSTANTS.md and the constants module together; text limits reuse the personas' constants. 04 pass: bodies, params and queries parsed with zod; BuildBase's records parsed in the facade, each template's fields in `model.ts`. 05 pass: AppError codes `template_library.not_found`, `template_library.template_invalid`, and the facade's `buildbase.api_token_refused` and `dependency.unavailable`. 06 pass: core logger only; a left-out template is logged by kind and count, never its content. 07 pass (largest new file 297 lines). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (`@buildbase/sdk/server` imported only in the facade). 02 pass with CR-070. 03 pass: one route `register` line, one facade export block; personas and sequences reached through their own writers (`createPersona`, `createSequence`) and schemas. 04 pass: BuildBase only through the facade. 05 pass: D1 only through the personas' and sequences' writers, all `forWorkspace`. 06 pass: no event (F-035 lists none; creating a persona or sequence emits none today). 07 n/a. 08 pass: new paths and schemas only.
- CL-TEST: 01 pass (AC-F035-1 and AC-F035-2 named). 02 pass: fake BuildBase (Collections, sign-in, permissions, webhooks), local D1 and KV, hand-made answers for refusals; no real host. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: `openapi.test.ts` only gained the four paths; nothing skipped or weakened.
- CL-SEC: 01 pass: every route declares `resources.read`, `offers.update` or `campaigns.launch`, decided by BuildBase in the tests. 02 pass: the org API token stays in the vault and the facade's memory; the cache holds only the Collections' public template content, keyed by organisation id, never the token. 03 n/a (no webhook). 04 pass: template content is data checked by the personas' and sequences' schemas, never executed; copies are a person's own items they review and edit. 05 pass: copies are workspace-scoped; a persona copy is personal (404 to others); no mail involved. 06 pass: the only outside call is BuildBase's Collections read.
- Change requests: CR-070 raised (non-blocking).

### T-047 Prospect import and discovery interface

**Status:** done

Kind: fullstack. Size: M. Features: F-036. Depends on: T-042. Completes: F-036.

CSV and domain-list import with mapping, dedupe and suppression filtering; the DiscoveryAdapter interface.

Steps:

1. Companies and contacts schemas.
2. Import routes and the import screen.
3. DiscoveryAdapter interface; optional Exa adapter disabled by default.
4. Skip imported addresses that `isSuppressed` finds (CR-048).
5. Store each contact's IANA time zone, which enrolments use for the send window (CR-059).
6. Define the drafting `contact` source and an `outreachDirectory` lookup for imported contacts (CR-050, CR-054).

Creates: `apps/api/src/features/import/**`, `packages/db/src/schema/companies.ts`, `packages/adapters/src/discovery/**`, `apps/app/src/routes/companies/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `packages/adapters/src/registry.ts`, `packages/testing/src/seed/demo/writers.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1 (Miniflare), the fake BuildBase and a fake Exa from `@ce/testing/fakes/exa`; no real host, provider or DNS is reached. No Cloudflare resource, no dependency (the CSV reader is our own; D-018) and no environment variable (D-024): discovery is turned on in the workspace's `discovery` settings section and its key lives in the workspace vault. Files outside the lists, judgment calls and follow-ups are in CR-071.
- Step 1 (companies and contacts schemas): `packages/db/src/schema/companies.ts` (`companies` one per workspace and domain, `contacts` one per workspace and address with `time_zone`, `imports` with the skipped rows and their reasons), migration `0017_companies.sql` with its snapshot, journal entry and lock. Indexes: `companies_workspace_domain` (unique), `companies_workspace_id`, `contacts_workspace_email` (unique), `contacts_workspace_company`, `imports_workspace_created`.
- Step 2 (import routes and the import screen): `apps/api/src/features/import/` (`csv.ts` reader for messy CSV: BOM, comma, semicolon or tab, quotes with separators and line breaks, CR/LF/CRLF, blank lines; `fields.ts` 11 fields guessed from headers, mapping checked; `rows.ts` candidates with skip reasons; `plan.ts` dedupe against the workspace, suppression and do-not-contact; `store.ts` one D1 batch split by D1_BOUND_PARAMETERS_MAX; `companies.ts` reads), routes `POST /v1/imports/preview`, `POST /v1/imports`, `GET /v1/imports`, `GET /v1/imports/{id}`, `GET /v1/companies`, `GET /v1/companies/{id}` (registered in the route registry). Screens: `/companies` (list newest first, Show more pages, empty, loading and error states), `/companies/$id` (the people known there), `/companies/import` (FileDrop or a pasted domain list, the guessed mapping as Selects with sample values, the summary and skipped rows with reasons before anything is saved, then the result); Companies in the navigation opens it. openapi.json and the typed client regenerated; docs/permissions.md lists the routes.
- Step 3 (DiscoveryAdapter, optional Exa off by default): `packages/adapters/src/discovery/` (the `DiscoveryAdapter` interface, shared error codes, `normalizeDomain`, the shared contract suite, the Exa adapter registered as kind `discovery`); `features/import/discovery/` (settings section `discovery`, default off; the key in the vault as `discovery.exa_api_key`); routes `GET /v1/discovery`, `PUT|DELETE /v1/discovery/{provider}/key` (recent sign-in), `POST /v1/discovery/{provider}/search` (refused with `discovery.not_enabled` unless turned on AND keyed; suggestions are answered, never stored).
- Step 4 (skip suppressed addresses, CR-048): `suppressedAmong` asks the account-wide suppression list for the whole file at once by address hash (the lookup `isSuppressed` does; a test checks they agree); suppressed people are skipped with reason `suppressed`, their companies kept. Do-not-contact domains are dropped through the `doNotContactLists` registry T-053 fills.
- Step 5 (time zones, CR-059): `contacts.time_zone` holds the imported IANA zone (unknown zones skip the person with `invalid_time_zone`); `contactTimeZone(workspace, address)` is exported for enrolments.
- Step 6 (drafting `contact` source and `outreachDirectory` lookup, CR-050, CR-054): `contactSource` (name, title, time zone) and `contactDirectory` (an imported address is known; the thread names its contact and company), registered in `src/http/routes/index.ts`.
- Demo: `packages/testing/src/seed/demo/companies-writer.ts` in DEMO_WRITERS seeds the 7 agencies and 10 people (the ids the threads and enrolments name) from one import, `agencies.csv`; nothing of the example is left unstored.
- Tests (Workers): `import.test.ts`: `CL-SEC-01 previewing and importing need campaigns.launch; reading companies and imports resources.read`, `AC-F036-1 a messy CSV: columns guessed from their headers, domains normalised, skipped rows reported with reasons`, `AC-F036-1 the preview shows the guessed mapping, sample values and the outcome, and saves nothing`, `AC-F036-1 a chosen mapping replaces the guess; a wrong one is refused`, `AC-F036-1 dedupes against the workspace: a second import adds only new people to known companies`, `AC-F036-1 a domain list ...`, `AC-F036-1 refuses an unreadable file, too many rows and a file with no way to a domain, saving nothing`, `AC-F036-1 a long file is saved whole, in statements D1 accepts` (IMPORT_ROWS_MAX rows). `filters.test.ts`: `AC-F036-2 drops addresses on the suppression list, from any workspace, keeping their companies`, `AC-F036-2 drops companies on a do-not-contact list, with their people`. `discovery.test.ts`: `CL-SEC-01 ...`, `AC-F036-3 every provider is off by default, and nothing is asked of it`, `AC-F036-3 a key alone, or being turned on alone, is not enough`, `AC-F036-3 with the workspace's own key and turned on, a search answers suggestions and saves nothing`, `AC-F036-3 a refused key and a busy provider are named; removing the key turns it off`. `companies.test.ts`: list, paging, imports, `CR-050`, `CR-054`, `CR-059` and `AC-F036-2 the import's suppression check finds what isSuppressed finds`. `csv.test.ts` (unit, messy fixtures): nine `AC-F036-1` tests. Adapters: `exa/contract.test.ts` runs the shared discovery contract (`AC-F036-3`, six checks) against the fake Exa; `exa/adapter.test.ts` (`AC-F036-3` registry and request, `AC-F036-1` normalizeDomain). jsdom: `apps/app/test/companies.test.tsx` (`AC-F015-5`, `CL-UI-04`, `AC-F036-1` company, CSV import with mapping change, domain list, `CL-UI-03`), axe clean. Seed: `companies-writer.test.ts`. Every F-036 criterion has a named test; T-047 completes F-036, FEATURES.md's boxes are left to a person.
- e2e (Chromium, `apps/app/e2e/companies.e2e.ts`, 7 passed): the demo's companies and a company's people, a CSV mapped, explained and imported, a domain list imported, and `CL-UI-05 CL-UI-06` axe with no sideways scroll at 375 and 1280 px in both themes.
- Screenshots (`pnpm screenshots`): `docs/screenshots/companies/` light and dark at 375 and 1280 px: `` (empty, before the demo is seeded), `list-`, `company-`, `import-`, `import-preview-`, `import-domains-`, `import-done-` (`*-375-light.png`, `*-375-dark.png`, `*-1280-light.png`, `*-1280-dark.png`).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 167, core 88, app 142, client 26, config 234, db 36, testing 92, ui 54; Workers: api 835, db 11, testing 3; budgets API 862 of 3072 KB, app initial JS 234 of 250 KB). `pnpm test:e2e` green (app 65 in 12 files, ui 16, client 3).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: eight constants added to CONSTANTS.md and the constants module together (IMPORT_ROWS_MAX, IMPORT_CSV_MAX_CHARACTERS, IMPORT_FIELD_MAX_CHARACTERS, IMPORT_COLUMNS_MAX, COMPANIES_PAGE_SIZE, DISCOVERY_RESULTS_MAX, DISCOVERY_TIMEOUT_SECONDS, D1_BOUND_PARAMETERS_MAX). 04 pass: bodies, params and queries parsed with zod; Exa's answer parsed with zod; CSV text read by the reader and every value checked. 05 pass: AppError codes `import.*`, `company.not_found`, `discovery.*`. 06 pass: no logging of addresses or keys; the Exa key never appears in an error (contract check). 07 pass (largest new file under 300 lines). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries; the app imports only constants from @ce/core). 02 pass with CR-071. 03 pass: one line each in the route, adapter and schema registries, the nav entry, the demo writers; the outreach directory, drafting sources and settings sections through their `define`. 04 pass: Exa is called only from `packages/adapters`. 05 pass: every query through `forWorkspace` (suppressions through `forInstance`, as the suppression feature). 06 n/a: F-036 lists no event; nothing reacts to an import yet. 07 n/a. 08 pass: new paths and schemas only.
- CL-TEST: 01 pass (AC-F036-1, -2, -3 named). 02 pass: fake BuildBase harness, fake Exa from @ce/testing, local D1; fake clock. 03 pass: the Exa adapter passes the shared discovery contract. 04 pass (coverage thresholds in verify). 05 pass: tests only gained entries (registry list, table lists, openapi paths); nothing skipped or weakened.
- CL-SEC: 01 pass: every route declares its key; key routes need a recent sign-in. 02 pass: the Exa key only in the vault, answered masked. 03 n/a (no webhook). 04 pass: CSV values and Exa suggestions are data, rendered as text by React, links only to the app's own routes and `mailto:`. 05 pass: companies and people are workspace-scoped (another workspace gets 404 and an empty list); no mail stored. 06 pass: the only outside call is Exa, an opt-in adapter with the workspace's own key.
- CL-UI: 01 pass (lint design tokens; tokens only in companies.css). 02 pass: no Letter typography or marker. 03 pass: sentence case; buttons name their action ("Import 3 companies", "Check the list"); skip reasons and errors say what happened and how to fix it. 04 pass: loading, empty and error states (jsdom tests). 05 pass: axe clean in jsdom and Chromium; native controls with labels. 06 pass: e2e at 375 and 1280 px in both themes and the screenshots. 07 pass: strings in en.json. 08 pass: data only through @ce/client hooks.
- CL-DATA: 01 pass (new migration only, locked). 02 pass: the three tables have workspace_id, created_at, updated_at and an index starting with workspace_id. 03 pass (EXPLAIN QUERY PLAN): the companies page uses `companies_workspace_id`, people counts and a company's people `contacts_workspace_company`, imports `imports_workspace_created`, dedupe `companies_workspace_domain` and `contacts_workspace_email`. 04 pass: `co_`, `ct_`, and `cor_` for imports (CR-071). 05 pass: no large content; an import keeps only its counts and skipped rows, the CSV itself is not stored.
- Change requests: CR-071 raised (non-blocking).

### T-048 Research workflow

**Status:** done

Kind: workflow. Size: L. Features: F-037. Depends on: T-045, T-047. Completes: F-037.

ResearchWorkflow: page budget, robots.txt, R2 page cache, Browser Run fallback, extraction and evidence.

Steps:

1. Workflow class and binding.
2. Fetcher with politeness rules; fake web for tests.
3. Extraction schema and evidence verification.
4. Handle `workspace.archived`: stop the workspace's research runs, and check `isWorkspaceActive(db, ws)` before starting or continuing one (AC-F012-2, CR-027).
5. Emit `research.completed` and register `.on("research.completed", notificationHandler("notifications.research_finished", ...))` with its recipients, with a test (CR-058).
6. Define the drafting sources for the company brief and ranked evidence (CR-054); call models through `createModelRunner` and pass pages through `quoteUntrusted` (CR-051).

Creates: `apps/api/src/workflows/research/**`, `packages/db/src/schema/research.ts`, `packages/testing/src/fakes/web/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`, `packages/core/src/events/catalog.ts`, `packages/testing/src/index.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, local R2 and the Workflows runtime (Miniflare), the fake web (`@ce/testing/fakes/web`, new), the fake Browser Run binding, the fake model server behind a fake Workers AI binding and the fake BuildBase; no real host, browser, model or DNS is reached. No Cloudflare resource was created (the Workflow `coldmailer-staging-research-workflow` is created by Cloudflare on the next deploy), no dependency and no environment variable (D-024; `BROWSER` stays optional, staging only). Files outside the lists and the judgment calls are in CR-072.
- Step 1 (Workflow class and binding): `apps/api/src/workflows/research/` (`index.ts` `ResearchWorkflow`, one instance per run, id the run's `cor_` id; `run.ts` the step loop; `steps.ts` the ordered steps `read pages`, `extract`, `save`, each durable with RETRY_DELAYS_SECONDS retries, a closing `fail` step after the last retry; `start.ts` `startResearch` for T-052/T-053), exported from `src/index.ts`, bound as `RESEARCH_WORKFLOW` in every configuration of `wrangler.jsonc`. Schema `packages/db/src/schema/research.ts` (`research_briefs` one per company with `run`, `runId`, `savedRun`, status, thin reason, review flag, brief, facts, pages, model and prompt version; `evidence` per company, run and rank), migration `0018_research.sql` with snapshot, journal entry and lock.
- Step 2 (fetcher with politeness rules; fake web): `fetch/` reads the home page, then one page per kind the persona names (links on the company's own site, else `/<word>`), at most the persona's `maxPages` and never above RESEARCH_MAX_PAGES, one at a time, with our user agent; robots.txt per RFC 9309 for every page and redirect; the R2 cache `pages/<domain>/<hash>.html` for PAGE_CACHE_DAYS; Browser Run when fetch gets no page or too little text; redirects kept on the site. `packages/testing/src/fakes/web/` with its test.
- Step 3 (extraction schema and evidence verification): `extract/schema.ts` documents and validates the fields (summary as the brief, what they do, who they serve, team size, locations, hiring, tools, signals, quotes); `prompts/extract-v1.ts` (`research.extract.v1`); `extract/evidence.ts` keeps a quote only when it appears in the text of the stored page, with source address, page title, capture time and the stored page's SHA-256, ranked with the persona's terms first, at most RESEARCH_EVIDENCE_MAX.
- Step 4 (`workspace.archived`, AC-F012-2, CR-027): `researchStopper` (`research.workspace_archived`) marks running briefs `stopped` with `research.failed` (`workspace_archived`) and ends their Workflows; `startResearch` and every step check `isWorkspaceActive` first.
- Step 5 (`research.completed` and `research_finished`, CR-058): events `research.started`, `research.completed`, `research.failed` v1 (topic `research`, `packages/core/src/events/research-catalog.ts`); `.on("research.completed", researchNotifier())` registers `notificationHandler("notifications.research_finished", researchFinished)`, which tells the run's starter (else the admins).
- Step 6 (drafting sources, `createModelRunner`, `quoteUntrusted`; CR-054, CR-051): `source.ts` defines the `company` source (brief and ranked evidence of the last saved run, ids `<company>/research/<run>/evidence/<rank>`), registered with `draftingSources.define` in `src/events/handlers/index.ts`; the extraction calls `createModelRunner(modelsContextFor(env))` with task `research` and quotes each page with `quoteUntrusted`.
- Demo: `packages/testing/src/seed/demo/research-writer.ts` in DEMO_WRITERS seeds one finished run per demo agency with its summary and quotes.
- Tests (Workers): `workflow.test.ts`: `AC-F037-2 AC-F037-3 reads the persona's pages, extracts the documented fields and keeps only quotes found in the stored pages`, `CL-AI-04 CL-SEC-04 quotes the pages as untrusted data and never follows links off the site`, `AC-F037-2 CL-AI-03 asks again once when the answer does not match, then fails the run as model_failed`, `AC-F037-4 a site that refuses us is marked thin and flagged for review, without asking the model`, `AC-F037-4 AC-F037-1 a robots.txt that keeps us out is honoured and the research is thin`, `AC-F037-4 pages with too little text, or no quote that checks out, are thin too`, `AC-F012-2 no research starts, and no page is read, for an archived workspace`, `CR-054 the drafting company source answers the brief and the ranked evidence of the last saved run`; `fetch/fetcher.test.ts`: `AC-F037-1 reads at most the persona's page budget, and never more than RESEARCH_MAX_PAGES`, `AC-F037-1 honours robots.txt for every page and redirect, and names itself in the user agent`, `AC-F037-1 stores each page in R2 under pages/<domain>/<hash>.html and reads it from there for PAGE_CACHE_DAYS`, `AC-F037-1 reads a page drawn by scripts, or one fetch cannot get, through Browser Run`, `AC-F037-4 says why nothing was read`; `fetch/robots.test.ts` (3, AC-F037-1), `fetch/pick.test.ts` (3), `extract/evidence.test.ts` (3, AC-F037-3), `run.test.ts` (2), `steps.test.ts` (`AC-F012-2 a step of an archived workspace's run stops it, records why and reads nothing` and 2 more), `handlers.test.ts` (`AC-F012-2 CL-EVENT-03 CL-EVENT-04 workspace.archived stops the workspace's running research once, ending its Workflows`), `notify.test.ts` (`CR-058 is registered for research.completed under notifications.research_finished`, `AC-F031-1 tells who started the run that the research is ready, once, linking to the company`, `AC-F031-1 AC-F037-4 thin research started by the system tells the admins it waits for review`), `catalog.test.ts` (CL-EVENT-01, -02, -03, AC-F037-4). Unit: `packages/testing/src/fakes/web/web.test.ts`, `research-writer.test.ts`.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 167, core 88, app 142, client 26, config 234, db 36, testing 95, ui 54; Workers: api 869, db 11, testing 3; budgets API 875 of 3072 KB, app initial JS 234 of 250 KB). No screen changed, so no screenshots and no e2e run (the demo's new research rows are not shown by any screen yet).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: ten RESEARCH_* constants added to CONSTANTS.md and the constants module together; RESEARCH_MAX_PAGES and PAGE_CACHE_DAYS read from `@ce/core/constants`. 04 pass: Workflow params, model output, Browser Run answers and event payloads parsed with zod. 05 pass: `RESEARCH_ERRORS` with kinds and codes; page failures are recorded outcomes, not swallowed errors. 06 pass: core logger only, ids and codes logged, never page text. 07 pass (every file under FILE_MAX_LINES). 08 pass. 09 pass: no new dependency (robots.txt, link picking and the cache are our own).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-072. 03 pass: one export in `src/index.ts`, a binding in `wrangler.jsonc`, one schema export, two handler lines and one `draftingSources.define` in the handler registry, events through the catalog. 04 pass: pages are read with the Worker's `fetch` and the `BROWSER` binding of Cloudflare; models only through the model runner. 05 pass: every query through `forWorkspace`. 06 pass: brief changes commit with their events in one batch; handlers never call each other. 07 pass: long work in a Workflow. 08 pass: no route, field or event removed (openapi unchanged).
- CL-TEST: 01 pass (AC-F037-1 to -4 named; F-037 completed). 02 pass: fake web, fake Browser Run, fake model server, fake BuildBase, fake clock; unique domains per test so the shared R2 cache never leaks between tests. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: tests only gained entries (handler list, table lists, writer counts).
- CL-SEC: 01 n/a (no route). 02 pass: nothing secret stored; the cache holds public pages only. 03 n/a (no webhook). 04 pass: pages are quoted with `quoteUntrusted` to a model with no tools; links a page names are followed only on the company's own public https site; model quotes are checked by code before they are kept. 05 pass: no mail is read or stored. 06 pass: only the company's own site (public https, no IPs, ports, credentials or private names) and Cloudflare's Browser Run and Workers AI.
- CL-EVENT: 01 pass (`catalog.test.ts`). 02 pass: `noun.past_tense_verb`, ids, counts and reasons only. 03 pass: the stopper is idempotent through processed_events (redelivery skipped); the notifier through delivery marks (sent once on redelivery). 04 pass: follow-ups carry the archived event's correlation and causation ids; run events the starter's correlation id. 05 pass: new types at version 1 only.
- Change requests: CR-072 raised (non-blocking).

### T-049 Fit scoring

**Status:** done

Kind: ai. Size: M. Features: F-038. Depends on: T-048. Completes: F-038.

Persona rules, model score with reason, threshold and the rejected list.

Steps:

1. Rules engine in core.
2. Score step in the research Workflow.
3. Evaluation set of scored companies.
4. Evaluation runs (CR-052, CR-054, decided at G1): `pnpm verify` keeps the stand-in floors of triage and the draft checker on the synthetic sets in `data/eval/synthetic/` only; add a manual command, outside `pnpm verify`, that scores triage, drafting and fit with the real model (staging's Workers AI) on the owner's sets in `data/eval/` (docs/EVALUATION-DATA.md) and prints the results for the gate notes.

Creates: `apps/api/src/features/fit/**`, `packages/core/src/fit/**`, `scripts/eval-real/**`

May edit: `apps/api/src/workflows/research/steps.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/features/triage/eval.test.ts`, `apps/api/src/features/drafting/eval.test.ts`, `package.json` (CR-052, CR-054, approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1 and the Workflows runtime (Miniflare), the fake web, the fake model server behind a fake Workers AI binding, a deterministic fit stand-in and a fake Cloudflare API; no real host, model or token is reached. No Cloudflare resource, dependency or environment variable was added (D-024; `pnpm eval:real` reads two settings from the person's shell, like Wrangler). Files outside the lists and the judgment calls are in CR-073.
- Step 1 (rules engine in core): `packages/core/src/fit/` (`@ce/core/fit`): `checkFitRules` runs size, region, then disqualifier (the persona's disqualifiers and negative keywords as whole words); `regions.ts` reads countries, ISO codes, US states and regions; unknown sizes and places never reject; `fitStatusOf` (accepted at or above the threshold); `company.scored` v1 (`events.ts`, spread into the catalog by `catalog.ts`, whose header comment became two `//` lines to stay at FILE_MAX_LINES). Five constants (FIT_REASON_MAX_CHARACTERS, FIT_PAGE_SIZE, FIT_EVAL_ACCURACY_MIN, FIT_EVAL_MIN_COMPANIES, FIT_EVAL_MIN_PER_KIND) in CONSTANTS.md and the constants module together.
- Step 2 (score step in the research Workflow): `score fit` in `apps/api/src/workflows/research/steps.ts` before `save`, doing `scoreFit` (`apps/api/src/features/fit/research-step.ts`): rules first, then `scoreCompany` through `createModelRunner` (task `research`, prompt `fit.score.v1`, research quoted with `quoteUntrusted`) against the persona version's `fitThreshold`; thin research gets the rules only; a model that cannot answer leaves the company `unscored`. Table `fit_scores` (`packages/db/src/schema/fit.ts`, migration `0019_fit.sql`); `company.scored` commits with the row. Routes `/v1/fit` (`GET /rejected`, `GET /{companyId}`, `POST /{companyId}/move-back`), openapi.json and the client regenerated; docs/permissions.md names them. Demo: `fit-writer.ts` in DEMO_WRITERS seeds each agency's score and reason.
- Step 3 (evaluation set of scored companies): `data/eval/synthetic/fit/personas.json` and `companies.jsonl` (50 synthetic companies, two personas: 15 fitting, 15 not, 7 size, 7 region, 6 disqualifier); `fit/eval/set.ts` (format, set problems, scoring) and `fit/eval/fit.ts` run them through `scoreCompany` with the stand-in (`fit/fixtures/stand-in.ts`) behind the Workers AI adapter and the evaluation runner (`fit/eval/runner.ts`): 49 of 50 (98%) against FIT_EVAL_ACCURACY_MIN 0.9; every rule case caught without a model call.
- Step 4 (evaluation runs, CR-052, CR-054): the triage and draft-checker tests now score the synthetic sets only (`triage/eval.test.ts`, `drafting/eval.test.ts`; the case context moved to `fit/eval/drafting-context.ts`). `pnpm eval:real` (`scripts/eval-real/run.mjs` starts `apps/api/src/features/fit/eval/real/main.ts` as its own Node process, outside `pnpm verify`) scores triage, drafting (checker accuracy, and the real model's drafts passing the checks) and fit on `data/eval/` with staging's Workers AI through Cloudflare's REST API (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, optional `EVAL_MODEL`) and prints a report for the gate notes (`--only`, `--limit`, `--synthetic`, `--json`). Run here only with fakes and with `--only=none` (modules load under Node); the owner's sets do not exist yet.
- Tests (Workers): `fit/workflow.test.ts`: `AC-F038-2 the model scores the researched company with a reason, against the persona's threshold`, `AC-F038-2 a score under the persona's threshold rejects the company, keeping the reason`, `AC-F038-1 a hard rule rejects the company before any model call is made for its fit`, `AC-F038-1 the rules read research too: a region or a negative keyword found on the site`, `CL-AI-03 a model that answers out of shape twice leaves the company unscored, and research still completes`, `AC-F037-4 thin research is not scored by the model, yet the rules still apply`, `CL-EVENT-03 the step run again for the same run changes nothing and emits nothing more`; `fit/routes.test.ts`: `AC-F038-3 a rejected company keeps its reason and a person moves it back`, `AC-F038-3 pages the rejected list, newest company first, and answers 404 for a company never scored`, `CL-SEC-01 reading needs resources.read and moving back campaigns.launch`; `fit/eval.test.ts`: `CL-AI-05 AC-F038-1 AC-F038-2 the synthetic set reaches FIT_EVAL_ACCURACY_MIN through fit scoring` and one scoring test; `fit/real-eval.test.ts` (3, CR-052 CR-054). Unit: `packages/core/src/fit/rules.test.ts` (`AC-F038-1` x4, `AC-F038-2 accepts at or above the persona's threshold and rejects below it`, `CL-EVENT-01 registers company.scored v1 on the research topic`, one more), `fit-writer.test.ts`. The T-048 research tests pass unchanged.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 167, core 95, app 142, client 26, config 234, db 36, testing 96, ui 54; Workers: api 884, db 11, testing 3; budgets API 883 of 3072 KB, app initial JS 234 of 250 KB). No screen changed, so no screenshots and no e2e run (the routes have no screen yet; T-052 and T-053 show fit).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the new limits and floors are constants; the stand-in's weights live in a fixture. 04 pass: the model answer (`fitAnswerSchema`), route params and query, eval files and the Cloudflare API answer are parsed with zod. 05 pass: `FIT_ERRORS` (`fit.not_found`, `fit.not_rejected`); a permanent model failure is a recorded `unscored` outcome, retryable ones are thrown for the Workflow. 06 pass: core logger only, ids and statuses logged, never reasons or page text; the eval tool writes its report to stdout and never prints the token. 07 pass (every file under FILE_MAX_LINES; `writers.ts` and `seed.test.ts` lost blank lines to stay at it). 08 pass. 09 pass: no new dependency.
- CL-ARCH: 01 pass (lint boundaries; the root script starts the API's tool as a process and imports nothing from apps/*). 02 pass with CR-073. 03 pass: one step in `steps.ts`, one route registration, one schema export, one catalog spread, one demo writer. 04 pass: models only through the model runner (the eval runner wraps the Workers AI adapter). 05 pass: every query through `forWorkspace`. 06 pass: the fit row and `company.scored` commit in one batch; moving back likewise. 07 pass: scoring runs inside the research Workflow. 08 pass: the API only grew (three paths, one event).
- CL-TEST: 01 pass (AC-F038-1 to -3 named; F-038 completed). 02 pass: fake web, fake model server, stand-in binding, fake Cloudflare API, fake clock. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: the triage and drafting evaluations now read the synthetic sets only, as decided at G1 (CR-052, CR-054), and assert every case is synthetic; other tests only gained entries.
- CL-AI: 01 pass: `createModelRunner` in the Workflow (resolution order, spend cap, usage); the evaluations use the same adapter. 02 pass: `prompts/score-v1.ts`, `fit.score.v1` recorded on each call and in the row. 03 pass: invalid answers asked again once, then `unscored` (`CL-AI-03` test). 04 pass: research's words are quoted as untrusted, the model has no tools, and code decides from its number. 05 pass: the fit set's floor runs in `pnpm verify` (synthetic only; real sets by `pnpm eval:real`). 06 pass: usage recorded by the model runner for each fit call.
- Change requests: CR-073 raised (non-blocking).

### T-050 Contact finding and verification

**Status:** done

Kind: backend. Size: M. Features: F-039. Depends on: T-049. Completes: F-039.

People from saved pages, pattern learning, built-in checks, provenance and optional finder or verifier adapters.

Steps:

1. contact_emails schema.
2. Pattern learner and MX check.
3. FinderAdapter and VerifierAdapter interfaces with optional adapters off by default.

Creates: `apps/api/src/features/contacts/**`, `packages/db/src/schema/contacts.ts`, `packages/adapters/src/finders/**`, `packages/adapters/src/verifiers/**`

May edit: `packages/db/src/schema/index.ts`, `packages/adapters/src/registry.ts`, `apps/api/src/workflows/research/steps.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, R2 and the Workflows runtime (Miniflare), the fake web, the fake model server, a fake DNS-over-HTTPS resolver, and a fake Hunter and fake ZeroBounce from `@ce/testing/fakes/hunter` and `@ce/testing/fakes/zerobounce`; no real host, resolver, provider or SMTP server is reached and no mailbox is probed. No Cloudflare resource, dependency or environment variable was added (D-024): finders and verifiers are turned on in the workspace's new `contact_finding` settings section and their keys live in the workspace vault. Files outside the lists, judgment calls and follow-ups are in CR-074.
- Step 1 (contact_emails schema): `packages/db/src/schema/contacts.ts`, table `contact_emails` (one row per address in a workspace: person, company, domain, source `page`, `pattern`, `finder` or `import` with its detail, the learned pattern, status `valid`, `risky`, `invalid` or `unchecked` with the deciding reason, each check's result, found and checked times, the run), migration `0020_contacts.sql` with its snapshot, journal entry and lock. Demo: `contact-emails-writer.ts` in DEMO_WRITERS seeds each demo person's checked address.
- Step 2 (pattern learner and MX check): `apps/api/src/features/contacts/`: `find/people.ts` reads people from research's saved pages (R2) without a model (JSON-LD `Person`, team cards, the addresses at the domain); `find/titles.ts` and `find/choose.ts` match them to the persona (named titles, then seniority) within MAX_CONTACTS_PER_COMPANY; `find/names.ts` and `find/patterns.ts` learn the domain's pattern (12 patterns, weak below CONTACT_PATTERN_MIN_EXAMPLES); `checks/mx.ts` asks the instance's `dns_resolver` endpoint once per domain; `checks/run.ts` and `checks/verdict.ts` run syntax, MX, pattern, free mail and the optional verifier and add them up; `find/find.ts` and `find/save.ts` write the new people, their addresses and every check in one batch; `research-step.ts` is the research run's new `find contacts` step in `workflows/research/steps.ts` (before `save`, skipped for a company fit rejected in the run); `enrollable.ts` (`enrollableAddress`, AC-F039-3) answers whether an address may be enrolled and checks a stale one again first (AC-F039-4). Routes `/v1/contacts` (`GET /providers`, `PUT` and `DELETE /providers/{provider}/key`, `GET /emails?companyId=`), openapi.json and the client regenerated; docs/permissions.md names them (no new key). Four constants (CONTACT_PAGE_PEOPLE_MAX, CONTACT_PATTERN_MIN_EXAMPLES, CONTACT_PROVIDER_TIMEOUT_SECONDS, CONTACT_EMAILS_PAGE_SIZE) in CONSTANTS.md and the constants module together.
- Step 3 (FinderAdapter and VerifierAdapter): `packages/adapters/src/finders/` (interface, error codes, address rule, contract suite, Hunter adapter) and `packages/adapters/src/verifiers/` (interface, error codes, contract suite, ZeroBounce adapter); adapter kinds `finder` and `verifier` (uses `finding`, `verifying`) registered in `registry.ts`; each runs only when listed in `contact_finding` AND its key (`finder.hunter_api_key`, `verifier.zerobounce_api_key`) is in the workspace vault, off by default.
- Tests (Workers): `contacts/workflow.test.ts`: `AC-F039-1 finds people on the saved team page first, at most MAX_CONTACTS_PER_COMPANY matching the persona`, `AC-F039-2 learns the domain's pattern from the page's addresses and checks syntax, MX and pattern`, `AC-F039-2 a domain without MX makes every address invalid, and an invalid address is given to no one`, `AC-F039-2 a resolver that cannot answer leaves the address unchecked`, `AC-F039-2 one address on the page makes a weak pattern: an address made from it is risky`, `AC-F039-2 the outside finder and verifier run only once turned on with the workspace's own key`, `AC-F039-2 a verifier that cannot answer leaves the built-in verdict`, `AC-F039-4 a known address is checked with its source and date, and checked again after REVERIFY_EMAIL_AFTER_DAYS`, `AC-F039-1 a company already holding MAX_CONTACTS_PER_COMPANY people gets no one new; known names are not added twice`, `AC-F039-1 a company fit scoring rejected is not looked at for people`; `contacts/enrollable.test.ts`: `AC-F039-3 a valid address may be enrolled; invalid, unchecked and unknown ones may not`, `AC-F039-3 a risky address may be enrolled only when the workspace accepts risk`, `AC-F039-3 free mail addresses are left out by default, even valid ones`, `AC-F039-4 an address checked longer ago than REVERIFY_EMAIL_AFTER_DAYS is checked again before it is answered`; `contacts/routes.test.ts`: `CL-SEC-01 providers need settings.read, keys settings.update and a recent sign-in, addresses resources.read`, `AC-F039-2 every finder and verifier is off by default; a saved key is answered masked and can be forgotten`, `AC-F039-4 answers each address with its source, check date and whether it may be enrolled`, one 404 test; unit tests in the same pool: `find/patterns.test.ts` (AC-F039-2 x7, pattern learning), `find/people.test.ts` (AC-F039-1 x5), `checks/checks.test.ts` (AC-F039-2 x6, AC-F039-3 x1). Adapters (unit): the finder contract (`AC-F039-1`, `AC-F039-2`, failures) and verifier contract (`AC-F039-2` x6) against the fakes, `hunter/adapter.test.ts` (4), `zerobounce/adapter.test.ts` (3), the registry's installed list. Demo: `contact-emails-writer.test.ts`. The research and fit tests pass unchanged.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 142, client 26, config 234, db 36, testing 97, ui 54; Workers: api 921, db 11, testing 3; budgets API 894 of 3072 KB, app initial JS 234 of 250 KB). No screen changed, so no screenshots and no e2e run (the routes have no screen yet; T-052 and T-053 show contacts).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the new limits are constants; MAX_CONTACTS_PER_COMPANY and REVERIFY_EMAIL_AFTER_DAYS read from @ce/core/constants; the name and title heuristics' sizes are named, not policy. 04 pass: Hunter's and ZeroBounce's answers, the DoH answer (the domains feature's parser), JSON-LD, route params, query and bodies and the settings section are parsed with zod or checked before use. 05 pass: `CONTACT_ERRORS`, `FINDER_ERRORS`, `VERIFIER_ERRORS`; a finder or verifier that fails is logged by code and recorded, never swallowed silently; a vault that cannot open skips providers with a warning. 06 pass: core logger only; ids, counts, statuses and codes logged, never an address, key or page text; ZeroBounce's request address (which holds the key) is never kept in an error. 07 pass (every file under FILE_MAX_LINES; `writers.ts` and `seed.test.ts` lost blank lines to stay at it). 08 pass. 09 pass: no new dependency.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-074. 03 pass: one step in `steps.ts`, one route registration and one settings section, one schema export, two adapter registrations, one demo writer. 04 pass: Hunter and ZeroBounce are called only from `packages/adapters`; DNS through the domains feature's DoH client (CR-046). 05 pass: every query through `forWorkspace`. 06 pass: the people, their addresses and the check rows commit in one batch; no event (nothing reacts yet, CR-074). 07 pass: contact finding runs inside the research Workflow. 08 pass: the API only grew (three paths, two adapter kinds, one table).
- CL-TEST: 01 pass (AC-F039-1 to -4 named; F-039 completed). 02 pass: fake web, DNS, Hunter, ZeroBounce, model server and clock. 03 pass: both new adapters pass their shared contract suites. 04 pass (coverage thresholds in verify). 05 pass: no test skipped or weakened; the db, registry, openapi and seed tests only gained entries.
- CL-SEC: 01 pass (`CL-SEC-01` test; keys need a recent sign-in). 02 pass: provider keys only in the vault, answered masked; fakes' keys are made up. 03 n/a (no webhook). 04 pass: page text and provider answers are only read (names, titles and addresses parsed, never followed; the test page's injected instruction adds nothing); addresses are re-parsed before use. 05 pass: no mail is read or stored; only addresses of people at prospect companies. 06 pass: outside calls only to the DNS resolver, and to Hunter and ZeroBounce (optional adapters with the workspace's own key, AGENTS.md).
- CL-DATA: 01 pass (new migration only, locked). 02 pass: `contact_emails` has workspace_id, created_at, updated_at and indexes starting with workspace_id. 03 pass: a company's addresses use `contact_emails_workspace_company`, an address the unique `(workspace_id, address)` index, a company's people `contacts_workspace_company`; stale addresses `contact_emails_workspace_checked`. 04 pass: new people get `ct_` ids; address rows are keyed by address (no prefix needed). 05 pass: pages stay in R2; rows hold only addresses and check results.
- Change requests: CR-074 raised (non-blocking).

### T-051 Angle writer and evidence check

**Status:** done

Kind: ai. Size: M. Features: F-040. Depends on: T-050. Completes: F-040.

Angle generation as validated JSON, verbatim evidence verification, one regeneration and first-email lint.

Steps:

1. Angle schema and prompt.
2. Verifier against stored evidence.
3. Planted-fabrication tests.
4. Define the drafting `angle` source (CR-054).

Creates: `apps/api/src/features/angles/**`, `packages/db/src/schema/angles.ts`

May edit: `packages/db/src/schema/index.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/workflows/research/steps.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-16: built and tested against local D1, R2 and the Workflows runtime (Miniflare), the fake web, the fake DNS and the fake model server behind a fake Workers AI binding; no real host or model is reached. No Cloudflare resource, dependency or environment variable was added (D-024; the first-email limits are the workspace's existing `sending` section). Files outside the lists, judgment calls and follow-ups are in CR-075.
- Step 1 (angle schema and prompt): table `angles` (`packages/db/src/schema/angles.ts`, migration `0021_angles.sql` with its snapshot, journal entry and lock): one row per contact and research run with use case, pain, the first-email template, each AI slot's text, the rendered subject and body, numbered claims with label, stored id and quote, failed checks, attempts, model, provider and prompt version. `apps/api/src/features/angles/`: `schema.ts` (`angleAnswerSchema`, AC-F040-1), `prompts/angle-v1.ts` (`angles.first_email.v1`; brief, evidence and contact quoted with `quoteUntrusted`), `template.ts` (the built-in first email until T-053), `context.ts`, `offer.ts` (the persona version's offer facts, no pricing or answers), `write.ts` (`writeAngle`: task `drafting`, one regeneration naming the failures, then flagged), `store.ts`, `events.ts` and `research-step.ts`, the research run's new `write angles` step in `workflows/research/steps.ts` (before `save`; only for a company fit scoring accepted in the run; not for thin research). `angle.drafted` v1 (`packages/core/src/events/angle-catalog.ts`, spread by `catalog.ts`). Seven constants (ANGLE_MAX_REGENERATIONS, ANGLE_TEXT_MAX_CHARACTERS, ANGLE_SLOT_MAX_CHARACTERS, ANGLE_SLOTS_MAX, ANGLE_CLAIMS_MAX, ANGLE_CHECK_EVAL_ACCURACY_MIN, ANGLE_CHECK_EVAL_MIN_CASES) in CONSTANTS.md and the constants module together. Demo: `angles-writer.ts` in DEMO_WRITERS seeds a ready angle for each demo person.
- Step 2 (verifier against stored evidence): `check/checker.ts` (`checkAngle`): slots, data slots, each claim cites its own kind (E evidence for the prospect, F offer facts for the product), labels exist, every cited snippet word for word (folded as research folds it) in the stored evidence or fact, claims in the email, no unsupported figure, and the workspace's first-email lint (AC-F040-3).
- Step 3 (planted-fabrication tests): `checker.test.ts` and the synthetic set `data/eval/synthetic/angles/checks.jsonl` (51 cases, 17 clean, 34 planted: made-up, paraphrased and misattributed quotes, unknown labels, uncited claims, invented figures, long or linked emails, empty and unknown slots); `eval.test.ts` scores 49 of 51 (96.1%) against ANGLE_CHECK_EVAL_ACCURACY_MIN 0.95, every clean case passing; the two misses are labelled on purpose (invented claims left out of the claims list, which code cannot see).
- Step 4 (drafting `angle` source, CR-054): `source.ts` (`angleSource`: the contact's newest ready angle's use case and pain), defined in `apps/api/src/events/handlers/index.ts` beside research's source.
- Tests (Workers): `angles/workflow.test.ts`: `AC-F040-1 writes each contact's angle as validated JSON whose claims point to the evidence the run stores`, `CL-AI-04 quotes the company's words and the contact as untrusted data, and names the offer's facts`, `AC-F040-2 a fabricated quote is written once more with the failed check named, then passes`, `AC-F040-2 a fabrication that survives the regeneration is flagged for a person, never ready`, `AC-F040-3 a first email over the workspace's lint never reaches review ready`, `CL-AI-03 an answer out of shape twice flags the angle with no text, and research still completes`, `AC-F040-1 no angle is written for a company fit scoring rejected, or for thin research`, `CL-EVENT-03 the step run again for the same run writes nothing and emits nothing more`; `angles/checker.test.ts` (AC-F040-1 x3, AC-F040-2 x5, AC-F040-3 x1); `angles/eval.test.ts` (`CL-AI-05 AC-F040-2 AC-F040-3 ...`, one scoring test); `angles/catalog.test.ts` (`CL-EVENT-01 CL-EVENT-02 ...`, `AC-F040-2 AC-F040-3 ...`); `angles/source.test.ts` (`AC-F040-1 a reply to a contact stays on the use case and pain of their newest ready angle`). Unit: `angles-writer.test.ts`. The research, fit and contacts tests pass unchanged.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 142, client 26, config 234, db 36, testing 98, ui 54; Workers: api 943, db 11, testing 3; budgets API 903 of 3072 KB, app initial JS 234 of 250 KB). No screen changed, so no screenshots and no e2e run (T-052 shows angles on the Review screen). No route, so openapi.json and the client are unchanged.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: limits and floors are the new constants; the lint limits come from the workspace's `sending` section. 04 pass: the model answer (`angleAnswerSchema`) and eval files are parsed with zod. 05 pass: model failures map to flag reasons; retryable errors are thrown for the Workflow; nothing swallowed. 06 pass: core logger only, ids and statuses logged, never email text. 07 pass (every file under FILE_MAX_LINES; `catalog.ts`, `writers.ts` and `seed.test.ts` lost lines to stay at it). 08 pass. 09 pass: no new dependency.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-075. 03 pass: one step in `steps.ts`, one catalog spread, one schema export, one drafting source line, one demo writer. 04 pass: models only through the model runner. 05 pass: every query through `forWorkspace`. 06 pass: each angle row and `angle.drafted` commit in one batch. 07 pass: angle writing runs inside the research Workflow. 08 pass: the API only grew (one event, one table).
- CL-TEST: 01 pass (AC-F040-1 to -3 named; F-040 completed). 02 pass: fake web, DNS, model server and clock. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: no test skipped or weakened; db and seed tests only gained entries.
- CL-AI: 01 pass (`createModelRunner`, task `drafting`). 02 pass: `prompts/angle-v1.ts`, version recorded per call and on the row. 03 pass: invalid answers asked again once by the runner, then flagged `invalid_output` (`CL-AI-03` test). 04 pass: pages' words and the contact quoted as untrusted, no tools, code decides. 05 pass: the angle checker's synthetic set and floor run in `pnpm verify` (synthetic only, D-022). 06 pass: usage recorded by the model runner for each call.
- Change requests: CR-075 raised (non-blocking).

### T-052 Review queue and calibration

**Status:** done

Kind: fullstack. Size: M. Features: F-041. Depends on: T-051. Completes: F-041.

Approve, edit or reject with reasons; calibration sample and persona change proposals.

Steps:

1. Review routes and screen from design/screens/Review.dc.html.
2. Calibration flow on the persona screen.
3. Feedback events into persona proposals.

Creates: `apps/api/src/features/review/**`, `apps/app/src/routes/review/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-16: built and tested against local D1 and the Workers runtime (Miniflare), the fake BuildBase, recording stand-ins for the sequence and research Workflows and the fake clock; no model, Workflow run, mail host or DNS is reached. No Cloudflare resource, runtime dependency or environment variable was added (D-024). Files outside the lists, judgment calls and follow-ups are in CR-076.
- Step 1 (review routes and screen): tables `angle_reviews`, `calibrations`, `calibration_marks`, `persona_proposals` (`packages/db/src/schema/review.ts`, migration `0022_review.sql` with snapshot, journal entry and lock). `apps/api/src/features/review/`: `queue.ts` and `store.ts` (accepted companies whose scoring run wrote an undecided angle, best fit first, REVIEW_PAGE_SIZE companies a page, only personas the member may see), `detail.ts` (first email, numbered claims with each stored snippet and its page or the offer, use case, pain, failed checks, fit, brief, the contact's checked address, the decision), `approve.ts` (slot edits, flagged angles only once edited, `enrollableAddress` per CR-074, time zone, the sequence's needed slots, then the sequence engine's `enrol`; the decision row and `angle.approved` with `edited` commit together), `reject.ts` (reason from the fixed list, `angle.rejected`), routes in `http/` registered as `/v1/review` (`resources.read`; deciding `drafts.approve`). Events `angle.approved`, `angle.rejected`, `calibration.marked` v1 (`packages/core/src/events/review-catalog.ts`, spread by `catalog.ts`). Three constants (REVIEW_PAGE_SIZE, REVIEW_FEEDBACK_MAX, PERSONA_PROPOSAL_MIN_SIGNALS) in CONSTANTS.md and the constants module together. Screen `/review` (`apps/app/src/routes/review/`, lazily loaded by route splitting) from design/screens/Review.dc.html: the queue with scores, the open prospect's first email in the Letter family with footnotes to Evidence (marker on saved words only; the check line only for an angle that passed every check), use case and pain, the contact with address status and provenance, "Reject" with the design's three reasons, "Edit draft" (slot texts) and "Approve and enrol" (a dialog picking sequence, mailbox and time zone; radios, since `@ce/ui`'s Select opens under a dialog overlay, CR-076). Navigation: Review opens `/review`.
- Step 2 (calibration on the persona screen): `calibration/start.ts` researches CALIBRATION_SAMPLE_SIZE companies (never researched first, newest first) with `startResearch` for the persona's current version; `calibration/marks.ts` stores a fit or not-fit mark with `calibration.marked`; `calibration/view.ts`; routes under `/v1/personas/{id}/calibration` and `/proposals/apply|dismiss` (`resources.read`; changes `offers.update`). The persona screen shows "Check N sample companies" below the editor (what research found, Fit / Not a fit as pressed buttons, rated count, start or new sample) and the suggested changes with Apply and Dismiss.
- Step 3 (feedback events into persona proposals): `proposals/propose.ts` works out changes by code (raise or lower the fit threshold, widen the staff range, add a place, drop a disqualifier, add a negative keyword, remove a title) from marks and rejections; handlers `review.proposals_from_marks` (`calibration.marked`) and `review.proposals_from_rejections` (`angle.rejected`) refresh the persona's proposals in their batch; Apply saves the next version through `savePersonaVersion`, Dismiss sticks. Demo: `review-writer.ts` in DEMO_WRITERS (approvals for the people the demo sequence enrolled, the demo persona's calibration of the seven agencies with five marks and the suggested threshold 67).
- Tests (Workers): `review/routes.test.ts`: `AC-F041-1 lists waiting angles best fit first, and shows one with its numbered claims and sources`, `AC-F041-1 AC-F041-3 approve enrols the contact with the angle's slots and records an unedited approval`, `AC-F041-3 an approval with changed slot texts is recorded as edited and enrols the edited words`, `AC-F041-1 reject records a reason from the fixed list and emits angle.rejected`, `AC-F041-1 approval is refused, and nothing enrolled, when the address may not be enrolled or the sequence needs other slots`, `AC-F041-1 a flagged angle is approved only once a person edited it`, `AC-F034-4 angles for a persona the member may not see stay out of their queue`, `CL-SEC-01 reading needs resources.read and deciding drafts.approve`; `review/calibration.test.ts`: `AC-F041-2 researches CALIBRATION_SAMPLE_SIZE companies for the persona's current version`, `AC-F041-2 answers 422 when the workspace has no company to research`, `AC-F041-2 fit and not-fit marks become a proposed change, applied as the persona's next version`, `AC-F041-2 wrong-person and not-a-fit rejections propose removing a title and a negative keyword; a dismissal sticks`, `CL-EVENT-03 a marked event delivered twice is handled once`, `CL-SEC-01 ...`; `review/propose.test.ts` (AC-F041-2 x6); `review/catalog.test.ts` (`CL-EVENT-01 CL-EVENT-02 ...`, `AC-F041-3 angle.approved says whether the person edited the angle, for results`). App (jsdom): `test/review.test.tsx` (AC-F015-5 AC-F041-1, CL-UI-04 x2, AC-F041-1 x3, AC-F041-3, AC-F041-2 x2, axe). Unit: `review-writer.test.ts`, `packages/db/test/schema-indexes.test.ts` (`CL-DATA-02 every table has an index that starts with workspace_id`). Browser: `apps/app/e2e/review.e2e.ts` (Review flow: queue and footnoted email, reject with a reason, write a sequence then approve an edited email and enrol, calibration mark and suggestion; axe and no sideways scroll at 375 and 1280 px in both themes).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 151, client 26, config 234, db 37, testing 99, ui 54; Workers: api 965, db 11, testing 3; budgets API 924 of 3072 KB, app initial JS 236 of 250 KB). `pnpm test:e2e` green (app 73 in 13 files, ui 16, client 3).
- Screenshots (D-024): docs/screenshots/review/ (`` queue, `prospect`, `edit`, `approve`; each 375 and 1280, light and dark) and docs/screenshots/personas/ (`` , `agent`, `version-1` now show the calibration panel below the editor). `openapi.json` and `packages/client/src/generated/` regenerated.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: limits are the new constants and CALIBRATION_SAMPLE_SIZE; the demo's suggested threshold is derived from its data. 04 pass: bodies, params and queries parsed by the routes' zod schemas; event payloads and stored proposal changes parsed with zod. 05 pass: `review.*`, `calibration.*` and `proposal.*` AppError codes; nothing swallowed (only an already-running research skips a sample company, logged). 06 pass: core logger, ids and codes only. 07 pass (every file under FILE_MAX_LINES; `catalog.ts`, `writers.ts`, `seed.test.ts` and `e2e/screenshots.ts` lost lines to stay at it). 08 pass. 09 pass: no new dependency.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-076. 03 pass: one route registry line each for `/v1/review` and the calibration routes, two handler lines, one schema export, one catalog spread, one nav entry, one demo writer, one import on the persona screen. 04 pass: no provider is called. 05 pass: every query through `forWorkspace`. 06 pass: each decision and mark commits with its event; handlers only write their own rows. 07 pass: research runs in its Workflow; nothing waits in a handler. 08 pass: the API only grew.
- CL-TEST: 01 pass (AC-F041-1 to -3 named; F-041 completed). 02 pass: fakes and recording Workflows only, fake clock. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: no test skipped or weakened; exact lists only gained entries.
- CL-SEC: 01 pass (every route names its key; `CL-SEC-01` tests; docs/permissions.md updated, no new key). 02 pass: no secret. 03 n/a (no webhook). 04 pass: prospect words and model output are rendered as text by React, never as HTML; no model is called. 05 pass: visibility of personal personas applied to the queue and calibration (`AC-F034-4` test); enrolment refuses another member's private mailbox. 06 pass: no outside call.
- CL-UI: 01 pass (lint; tokens only). 02 pass: Letter family only for the first email and its slot editor; marker only in Evidence. 03 pass: sentence case, buttons name their action ("Approve and enrol", "Edit draft", "Research 10 sample companies"), problems say what to do. 04 pass: loading skeletons, empty queue, error notices (`CL-UI-04` tests). 05 pass: axe in jsdom and Chromium; radios, pressed buttons and labelled groups; default-size (44px) buttons. 06 pass: e2e and screenshots at 375 and 1280 in both themes. 07 pass (lint). 08 pass: data only through @ce/client hooks.
- Change requests: CR-076 raised (non-blocking).

### T-053 Campaigns and company ownership

**Status:** done

Kind: fullstack. Size: M. Features: F-042. Depends on: T-052. Completes: F-042.

Campaign model and launch checks, company claims, do-not-contact imports, pause and resume.

Steps:

1. Schemas and routes.
2. Campaign screen tying offer, persona version, sequence, mailboxes and model.
3. Enrol approved contacts into SequenceWorkflow.
4. Enrol approved contacts through the sequence engine's `enrol`; move the enrolments of a removed mailbox (paused as `mailbox_removed` on `credential.removed`) to another mailbox of the campaign's pool, or leave them paused when none is left (AC-F018-4, CR-041, CR-059).
5. With company ownership, hold colleagues enrolled after a company's reply as colleagues enrolled before it are held, until triage of that reply lets them go (CR-061, decided at G1).
6. Give Campaigns its own screen in place of `/sequences`, with the sequence's mailbox pool, A/B subjects and launch (CR-060), and fill the inbox's context pane and row names from contacts, companies and campaigns (CR-057).
7. Stuck sends (CR-049, CR-050, CR-056, decided at G1): a message left in `sending` after a crash is still never retried automatically (never twice beats never). After a new constant SEND_STUCK_MINUTES it shows as Needs a look on its thread and on its enrolment or draft, until the Sent sync reads its copy (then it is `sent`) or a person marks it sent or failed.

Creates: `apps/api/src/features/campaigns/**`, `packages/db/src/schema/campaigns.ts`, `apps/app/src/routes/campaigns/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `apps/api/src/events/handlers/index.ts`, `apps/api/src/features/send/**`, `apps/api/src/features/inbound/**`, `apps/api/src/features/sequences/**`, `apps/app/src/routes/inbox/**` (CR-049, CR-057, CR-059, CR-060, CR-061, approved by the owner on 2026-11-16)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-17: built and tested against local D1 and the Workers runtime (Miniflare), the fake BuildBase, the fake SMTP and IMAP servers, recording stand-ins for the sequence Workflows and the fake clock; no model, mail host or DNS outside localhost is reached. No Cloudflare resource, runtime dependency or environment variable was added (D-024). Files outside the lists, judgment calls and follow-ups are in CR-078.
- Step 1 (schemas and routes): tables `campaigns`, `campaign_mailboxes`, `company_claims`, `dnc_domains` (`packages/db/src/schema/campaigns.ts`, migration `0023_campaigns.sql` with snapshot, journal entry and lock; every table led by `workspace_id`). Events `campaign.created`, `campaign.launched`, `campaign.paused`, `campaign.resumed`, `company.claimed`, `enrollment.moved` v1 and `enrollment.stopped` v2 (the two new stop reasons only; v1 unchanged) in `packages/core/src/events/campaign-catalog.ts`. Five constants (SEND_STUCK_MINUTES, CAMPAIGNS_PAGE_SIZE, CAMPAIGN_MAILBOXES_MAX, CAMPAIGN_SUBJECTS_MAX, CAMPAIGN_TEXT_MAX_CHARACTERS) in CONSTANTS.md and the constants module together. `apps/api/src/features/campaigns/`: `definitions.ts` (create and change: offer, persona version, one sequence a campaign, pool of own or shared mailboxes, A/B subjects, footer), `checks.ts` (launch checks: pool, each mailbox usable on a passing domain that may carry cold email, footer, the sequence's AI slots), `lifecycle.ts` (launch, pause, resume, each with its event; resume checks again), `enrol.ts` and `pool.ts` (the persona's campaign; least busy usable pool mailbox), `guard.ts` (do-not-contact and company claims through the new `enrollmentGuards` of `enrol`), `dnc.ts`, `directory.ts`, `usage.ts`, `offer-source.ts`, `handlers.ts` (`campaigns.enrollments_woken` on launch and resume), routes registered as `/v1/campaigns` (reading `resources.read`; changing `campaigns.launch`).
- Step 2 and 6 (campaign screen in place of `/sequences`): `/campaigns` (list with state, offer and persona version, sequence, launch date; links to the do-not-contact list and the sequences), `/campaigns/$id` (from design/screens/Sequence.dc.html: target line and status, the one primary action Launch, Pause or Resume, launch checks in words, the sequence's steps with "Edit <sequence>", sending rules: Send from (the pool), Subject line A and B, postal address and opt-out line, model; enrolled contacts with Needs a look), `/campaigns/new`, `/campaigns/do-not-contact`; all lazily loaded by route splitting. Navigation: Campaigns opens `/campaigns`. Inbox (CR-057): rows read "Priya Raman, Copperleaf Digital" once the contact is known, the context pane shows the company (name, domain, team size, place), the contact and title, and the campaign holding it with a link, through `GET /v1/campaigns/directory`.
- Steps 3 and 4 (enrol approved contacts; pool): Review's "Approve and enrol" enrols into the campaign of the angle's persona through `approveAngle` and the sequence engine's `enrol` (CR-075, CR-076); the dialog picks among the persona's campaigns and warns when another campaign holds the company (AC-F042-2). `credential.removed` moves a removed mailbox's enrolments to another usable pool mailbox (`enrollment.moved`) or leaves them paused as `mailbox_removed`; a later pool change moves them (AC-F018-4, CR-041, CR-059). `enrollableAddress` is asked on enrolment (review) and by the engine before each step of a found contact (CR-074); manual enrolment takes the contact's stored time zone (CR-071); the drafting offer layer reads the campaign's offer (CR-067); claimed companies are known to the outreach filter (CR-050); the persona, offer and mailboxes a campaign uses stay shared (CR-068).
- Step 5 (CR-061): a colleague enrolled while others at the company are held for a reply waiting for triage starts accounting for replies where the oldest of them does (`companyRepliesSeenAt`), so the same replies hold it until triage releases them.
- Step 7 (CR-049, CR-050, CR-056): a message `sending` longer than SEND_STUCK_MINUTES is never retried automatically and shows as Needs a look on its thread (inbox thread pane), its draft (composer) and its enrolment (`needsALook`); the inbound sync settles it `sent` when it reads its Sent copy; a person marks it sent or failed (`GET /v1/sends/stuck`, `POST /v1/sends/{id}/settle`; `threads.read_shared` and `campaigns.launch`).
- Demo (owner's request): `campaigns-writer.ts` in DEMO_WRITERS: "Agency finance leads" sells the demo offer to "Agency finance lead" version 3 with its own sequence "Agency finance leads, researched" (the angle writer's first email `{{ai:subject}}`, opener, bridge, ask, then two follow-ups), two subject lines, a placeholder postal address, the founder's mailbox and `hello@` as pool, launched, and two do-not-contact domains.
- End-to-end in `pnpm dev` (the owner's check, headless Chromium, the local state set aside and restored afterwards): after setup with the fake BuildBase and `pnpm seed:demo`, the founder opened the persona "Agency finance lead", followed Campaigns to "Agency finance leads" (Running, "InvoiceBot to Agency finance lead, version 3", sequence "Agency finance leads, researched"), approved James Holt in Review (the dialog picked the campaign, time zone Europe/London), and the campaign's Enrolled contacts showed "James Holt, james@copperleafdigital.example, Running, 0 sent, From hello@example.com, nothing sent yet".
- Tests (Workers): `campaigns/routes.test.ts`: `AC-F042-1 a campaign launches only once its mailboxes and domains pass checks and its footer is set`, `AC-F042-1 an empty pool, a failing domain and a sequence needing slots no angle fills fail the checks`, `AC-F041-1 AC-F042-2 approving enrols into the persona's campaign from its pool and claims the company`, `AC-F042-2 another campaign sees the company held and cannot enrol anyone there`, `AC-F042-1 approving needs a campaign for the persona and a pool mailbox that can send`, `CL-SEC-01 reading needs resources.read and changing campaigns.launch`, `AC-F013-2 the persona, offer and mailboxes a campaign uses are in use, so they stay shared`; `campaigns/dnc.test.ts` (AC-F042-3 x2); `campaigns/registries.test.ts` (CR-067, CR-050, CR-071); `campaigns/catalog.test.ts` (`CL-EVENT-01 CL-EVENT-02 ...`, `CL-EVENT-03 the wake handler is registered for launch and resume, and a redelivery is handled once`); `sequences/campaign.test.ts`: `AC-F042-4 pausing holds every enrolment where it is; resuming goes on from there`, `AC-F042-4 a draft campaign's enrolments wait for its launch`, `AC-F042-1 the first email takes the campaign's A/B subject and every email ends with its footer`, `AC-F042-3 an enrolment at a domain put on the do-not-contact list stops before its next step`, `AC-F039-3 CR-074 a found contact's address is checked again before each step`; `sequences/pool.test.ts` (AC-F018-4 x2, `AC-F032-5 CR-061 a colleague enrolled after a company's reply is held by it until triage`); `send/stuck.test.ts` (CR-049, CR-056, CL-SEC-01); `inbound/stuck.test.ts` (`CR-050 its Sent copy settles a message left sending`). App (jsdom): `test/campaigns.test.tsx` (AC-F042-1 x5, AC-F042-3, AC-F042-4, CL-UI-04, CR-049, axe), `test/inbox-context.test.tsx` (CR-057, CR-049), `test/review.test.tsx` (`AC-F041-1 AC-F042-2 approve and enrol sends the angle's run and its persona's campaign`). Unit: `campaigns-writer.test.ts`. Browser: `apps/app/e2e/campaigns.e2e.ts` (persona to campaign, approve in Review and see the enrolment; another campaign warned off a held company; pause, and resume refused while a check fails; do-not-contact import; axe and no sideways scroll at 375 and 1280 px in both themes), `review.e2e.ts` (approves into the demo campaign).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 162, client 26, config 234, db 37, testing 100, ui 55; Workers: api 991, db 11, testing 3; real round-trip dry run 33; budgets API 943 of 3072 KB, app initial JS 239 of 250 KB). `pnpm test:e2e` green (app 81 in 14 files, ui 18, client 3), after rebasing onto the `@ce/ui` dropdown fix (d32fc98).
- Screenshots (D-024): docs/screenshots/campaigns/ (`` the list, `campaign`, `new`, `do-not-contact`; each 375 and 1280, light and dark), and docs/screenshots/inbox/ (rows named by contact and company, the context pane with the company and its campaign), docs/screenshots/review/ (the approve dialog with the campaign) and docs/screenshots/sequences/ retaken. `openapi.json` and `packages/client/src/generated/` regenerated.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: limits are the five new constants, IMPORT_ROWS_MAX and SEQUENCE_WAIT_MAX_DAYS. 04 pass: bodies, params and queries parsed by the routes' zod schemas; event payloads parsed in handlers. 05 pass: `campaign.*` and `send.not_stuck`/`send.message_not_found` AppError codes; refusals of `usableMailbox` read as "cannot send" only for AppErrors. 06 pass: core logger, ids only. 07 pass (every file under FILE_MAX_LINES; `engine.ts` 299, `catalog.ts`, `writers.ts`, `seed.test.ts` and `e2e/screenshots.ts` at 300 after dropping blank lines). 08 pass. 09 pass: no new dependency.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-078. 03 pass: one route line each for `/v1/campaigns` and `/v1/sends`, two handler lines, one schema export, one catalog spread, the nav entry, one demo writer; the guard, do-not-contact list, directory lookup, usage check and drafting source through their registries; `enrollmentGuards` is a new extension point of `enrol`. 04 pass: no provider is called. 05 pass: every query through `forWorkspace`. 06 pass: each campaign change, claim, move and settle commits with its event; handlers only wake Workflows. 07 pass: holds and waits are the Workflow's; nothing waits in a handler. 08 pass: the API only grew (`approveAngle` input gained `campaignId`, `sequenceId`/`mailboxId` became optional together; `timeZone` of manual enrolment optional; `Enrolment` gained `needsALook`; `enrollment.stopped` gained version 2).
- CL-TEST: 01 pass (AC-F042-1 to -4 named; F-042 completed). 02 pass: fakes and recording Workflows only, fake clock. 03 n/a (no adapter). 04 pass (coverage thresholds in verify). 05 pass: no test skipped or weakened; exact lists only gained entries; the navigation tests now follow Campaigns to `/campaigns` and the inbox flows find rows by the contact's name, as step 6 asks.
- CL-SEC: 01 pass (every route names its key; `CL-SEC-01` tests; docs/permissions.md updated, no new key). 02 pass: no secret. 03 n/a (no webhook). 04 pass: names and domains are rendered as text by React; footer values are data slots, never templates. 05 pass: pools hold only own or shared mailboxes; approvals pick only mailboxes the member may use; stuck sends only of own or shared mailboxes. 06 pass: no outside call.
- CL-UI: 01 pass (lint; tokens only; one rule added: long addresses wrap). 02 pass: no Letter or marker added. 03 pass: sentence case, buttons name their action ("Launch campaign", "Pause campaign", "Mark as sent"), checks say what to fix. 04 pass: loading skeletons, empty states, problem notices (`CL-UI-04` test). 05 pass: axe in jsdom and Chromium; labelled fields, checkboxes, radios. 06 pass: e2e and screenshots at 375 and 1280 in both themes. 07 pass (lint). 08 pass: data only through @ce/client hooks.
- CL-DATA: 01 pass (new migration only, locked). 02 pass (`schema-indexes` test: every table has an index led by `workspace_id`; all have the scope columns). 03 pass: lists use `campaigns_workspace_id`, `dnc_domains_workspace_domain`, `enrollments_workspace_sequence`; claims by `company_claims_workspace_domain`; pools by `campaign_mailboxes_workspace_campaign_mailbox`; stuck sends by `messages_workspace_idempotency` and `messages_workspace_thread`. 04 pass: `cmp_` ids; claims keyed by domain, pools by campaign and mailbox. 05 pass: no content in D1 beyond names, subject lines and the footer.
- Change requests: CR-078 raised (non-blocking).

### T-054 Results

**Status:** done

Kind: fullstack. Size: M. Features: F-043. Depends on: T-053. Completes: F-043.

Rates by persona, angle, step, mailbox and model, and the unedited-draft share.

Steps:

1. Aggregation handlers into results tables.
2. Results screen with drill-down to threads.
3. Count `message.sent` per sending domain and warn at DOMAIN_WARN_DAILY_VOLUME (CR-046, CR-049).
4. Read the enrolment events and the steps' idempotency keys `<enrolment>:<position>` for the step rates (CR-059).

Creates: `apps/api/src/features/results/**`, `packages/db/src/schema/results.ts`, `apps/app/src/routes/results/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/app/src/config/nav.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-19: built and tested against local D1 and the Workers runtime (Miniflare), the fake BuildBase, recording stand-ins for the Workflows and the fake clock; no model, mail host, DNS or outside service is reached. No Cloudflare resource, runtime dependency or environment variable was added (D-024; no chart library: the persona chart is CSS bars on the `viz-*` tokens, as design/system's data visualisation rules ask). Files outside the lists, judgment calls and follow-ups: CR-080.
- Step 1 (aggregation handlers into results tables): `packages/db/src/schema/results.ts` (`result_enrollments`, `result_sends`, `result_drafts`, `result_counts`; migration `0024_results.sql` with snapshot, journal entry and lock; every table led by `workspace_id`). Handlers in `apps/api/src/features/results/` registered for `enrollment.started` (`results.enrollment_recorded`), `angle.approved` (`results.angle_counted`, CR-075, CR-076: persona version, angle, `edited`), `message.sent` (`results.send_counted`), `triage.completed` (`results.reply_counted`) and `unsubscribe.received` (`results.unsubscribe_counted`); each keeps per-day counters for the campaign (and every campaign) by persona, angle, step, mailbox and model in its own batch. `GET /v1/results` (`resources.read`): totals, by persona, angle, step, mailbox, model (reply drafts and first emails, drafts and sent unedited), and busy domains, over 1 to RESULTS_PERIOD_DAYS_MAX UTC days.
- Step 2 (screen with drill-down): `/results` (design/screens/Results.dc.html: campaign and period filters, the four totals, reply rate by persona as labelled bars, by angle, which step got the reply, by mailbox, drafts sent without edits by model) and `/results/threads` (the threads behind any number, each opening in the inbox; `GET /v1/results/threads`, `threads.read_shared`, own and shared mailboxes only). Results in the navigation opens the screen; the route is code-split (app initial JS 240 of 250 KB).
- Step 3 (CR-046, CR-049): every `message.sent` counts toward its sending domain's UTC day; the send that reaches DOMAIN_WARN_DAILY_VOLUME logs a warning, and the results screen shows a notice for each domain at or over it today.
- Step 4 (CR-059): step rates come from the steps' idempotency keys `<enrolment>:<position>`; `enrollment.started` records what an enrolment is grouped by (campaign, persona, approved angle and its model), worked out again from the engine's, campaigns' and review's rows when a send is handled first.
- Tests (Workers): `results/routes.test.ts`: `AC-F043-1 rates are counted from the send and reply events, per persona, angle, step and mailbox`, `AC-F043-1 a cold email counts once its message.sent is handled, and once only`, `AC-F043-1 the results carry no opens or clicks`, `AC-F043-2 machine-labelled tracking events are excluded: results read no tracking event`, `AC-F043-1 automatic mail is not a reply; a later reply is not counted twice; a relabel moves the count`, `AC-F043-1 an unsubscribe from the link or a reply counts once`, `AC-F043-1 the period counts UTC days back from today`, `AC-F043-3 each group lists the threads it counts`, `AC-F043-3 threads of a mailbox the member may not see are left out`, `CL-SEC-01 results need resources.read and their threads threads.read_shared`; `results/counting.test.ts`: `AC-F043-1 the share of drafts sent unedited is counted per model, for replies and first emails`, `T-054 a sending domain reaching DOMAIN_WARN_DAILY_VOLUME today is warned about`, `CL-EVENT-03 a send handled before the enrolment's events still counts toward its angle`. App (jsdom): `test/results.test.tsx` (AC-F043-1, AC-F043-2, AC-F043-3, CL-UI-04 with axe). Browser: `apps/app/e2e/results.e2e.ts` (`AC-F043-1 Results in the navigation opens the rates of the demo campaign, measured by replies`, `AC-F043-3 a persona's replies open their threads, and a thread opens in the inbox`, axe and no sideways scroll at 375 and 1280 px in both themes). Demo: `results-writer.test.ts` (`T-054 seeds consistent counters ...`). F-043 is completed: AC-F043-1 to -3 each have named tests.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 167, client 26, config 234, db 37, testing 101, ui 55; Workers: api 1004, db 11, testing 3; real round-trip dry run; budgets API 952 of 3072 KB, app initial JS 240 of 250 KB). `pnpm test:e2e` green (app 87 in 15 files, ui 18, client 3). `pnpm screenshots` saved 284 screenshots; one earlier run timed out on the sending-domains screen's "Add and check" (not touched by this task) and passed when run again.
- Screenshots (D-024): docs/screenshots/results/ (`` the results of the demo campaign, `threads` the persona's replies; each 375 and 1280, light and dark): `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png`, `threads-375-light.png`, `threads-375-dark.png`, `threads-1280-light.png`, `threads-1280-dark.png`. Demo (`results-writer.ts` in DEMO_WRITERS): three weeks of the demo campaign (weekdays, about 8% replied, a third of them positive, a few unsubscribes) over three angles, three steps, the pool's two mailboxes and the Workers AI model's reply drafts and first emails, with the example's five threads as its replied enrolments. `openapi.json` and `packages/client/src/generated/` regenerated.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the four new RESULTS_* constants, DOMAIN_WARN_DAILY_VOLUME and ANGLE_TEXT_MAX_CHARACTERS. 04 pass: queries parsed by the routes' zod schemas; event payloads parsed in handlers. 05 pass: no thrown strings; nothing swallowed. 06 pass: core logger only; the domain warning logs the domain and counts, no address or body. 07 pass (every file under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-080. 03 pass: one route line, five handler lines, one schema export, the nav entry, one demo writer; no other feature edited. 04 pass. 05 pass: every query through `forWorkspace`. 06 pass: counters change in the handler's own batch, recorded once per event (`processed_events`); handlers never call each other. 07 n/a. 08 pass: the API only grew (two paths); no event changed.
- CL-TEST: 01 pass. 02 pass: fakes only, fake clock. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass: nothing skipped or weakened; exact lists only gained entries; the navigation test now finds the built Results screen instead of the placeholder.
- CL-SEC: 01 pass (every route names its key; `CL-SEC-01` test; docs/permissions.md updated, no new key). 02 pass: no secret. 03 n/a. 04 pass: names, use cases and model names are rendered as text by React. 05 pass: the drill-down lists only own and shared mailboxes' threads; private mailboxes are counted, never listed. 06 pass: no outside call.
- CL-UI: 01 pass (lint; tokens only, `viz-strong`/`viz-medium` bars, `line` borders). 02 pass: no Letter or marker. 03 pass: sentence case; problems say what to do (busy domain, partial). 04 pass: skeleton, empty state, problem notice (`CL-UI-04` test). 05 pass: axe in jsdom and Chromium; labelled selects; every number is a link whose name includes its value. 06 pass: e2e at 375 and 1280 px in both themes, screenshots. 07 pass (all strings in en.json). 08 pass (data through `@ce/client` hooks).
- CL-PERF: 01 pass (API 952 of 3072 KB; app initial JS 240 of 250 KB, the results screen is a lazy chunk). 02 n/a (inbox untouched). 03 pass: the results read at most RESULTS_COUNT_ROWS_MAX counter rows (`result_counts_workspace_campaign_day_key`), the drill-down pages by RESULTS_THREADS_PAGE_SIZE on `result_sends_workspace_sent`, `result_enrollments_workspace_replied`/`_unsubscribed` and `result_drafts_workspace_at`.
- Change requests: CR-080 raised (non-blocking).

### T-055 Gate G2: AI research

**Status:** done

Approved by the owner on 2026-11-19.

Kind: gate. Size: S. Features: F-033, F-034, F-035, F-036, F-037, F-038, F-039, F-040, F-041, F-042, F-043. Depends on: T-054, T-046.

Run a 50-company sample end to end and stop for human approval.

Steps:

1. Run CL-GATE.
2. Use data/eval/companies/target-companies.csv when the owner provided it; otherwise stop and ask for it (a synthetic sample cannot pass this gate).
3. Write docs/gates/G2.md with the sample, approval rate and unedited share.
4. Report triage and drafting accuracy measured with the real model on the owner's sets (T-049's manual command), not the stand-ins (CR-052, CR-054); G1 waived this and the real data is still owed.

Creates: `docs/gates/G2.md`

May edit: only always-editable files

Checklists: CL-GATE.

Done when:

- [x] checklist passed
- [x] documented
- [x] human approved

Evidence:

- 2026-11-19: gate walked; `docs/gates/G2.md` written (what P2 built per task, screenshot folders per screen, tests, simulation, synthetic and real evaluation status, staging checks, the local end-to-end flow, a demo on staging, CL-GATE results, open change requests split into owner decisions before P3 and non-blocking, Cloudflare dashboard and BuildBase console actions, evaluation data needed, risks). Set to `in review`. "checklist passed" is left unticked: CL-GATE-02 and CL-GATE-03 are not fully met, and steps 2 to 4 could not be done (below). "human approved" is for a person.
- Dependencies: T-054 and T-046 are `done`, as is every P2 task (T-043 to T-054).
- Step 2, 50-company sample: NOT run. `data/eval/companies/target-companies.csv` does not exist (`data/eval/` holds only `synthetic/`); no synthetic sample was made, since one cannot pass this gate; research on staging also needs first-run setup, which stops at the BuildBase step. Step 3: no sample, so no approval rate or unedited share (the local demo's Results show only seeded counters: 270 sent, 22 replies, 7 positive).
- Step 4, real-model evaluation: NOT run. No owner set exists in `data/eval/triage/`, `drafting/` or `fit/`, so `pnpm eval:real` had nothing to score; no outside service was called. Synthetic floors in `pnpm verify`, all with deterministic stand-ins on synthetic data written by the same agent (D-022: never a gate result): triage 163 of 165 (98.8%, floor 0.85), draft checker 58 of 60 (96.7%, floor 0.95), fit 49 of 50 (98%, floor 0.9; rules 20 of 20 with no model call), angle checker 49 of 51 (96.1%, floor 0.95). Scores read through a temporary assertion, removed afterwards.
- Simulation: `pnpm --filter @ce/api test:simulation` passed in 112 s: seed 41, 500 enrolments, 969 sends, 310 replies, 147 out-of-office (27 over an untriaged reply), 3,627 checks, 939 wakes, 5,805 events, 287 stopped, 158 completed, 0 violations.
- CL-GATE: 01 pass with notes (all 12 P2 tasks `done`; every open change request non-blocking; owner decisions before P3 listed in G2.md). 02 partly met: `TURBO_FORCE=true pnpm verify` green in 600 s (unit: adapters 188, core 95, app 167, client 26, config 236, db 37, testing 101, ui 55; Workers: api 1004, db 11, testing 3, e2e-real dry run 33; budgets API 952 of 3072 KB, app initial JS 240 of 250 KB) and `pnpm test:e2e` green in 684 s (ui 18, client 3, app 87 in 15 files); not met: `origin/main` is 138 commits behind (an ancestor) and Workers Builds is not connected. 03 not run on staging (setup incomplete); the local flow had no page errors and no 5xx. 04 written for review (G2.md, "Demo on staging" and "Local end-to-end flow"). 05 pass: every P2 task naming CL-SEC (T-043 to T-048, T-050, T-052 to T-054) or CL-UI (T-043 to T-045, T-047, T-052 to T-054) has results in its evidence, none failed.
- Staging over HTTPS (2026-11-19, P2 deployed at `c132b34`): API `/health` 200 (vault ok, setup required, admin not claimed); `/config.json` 503 `config.not_configured` (expected before setup); `/v1/setup/status` 200 (`required`, `setup_code`, vault ready); `/openapi.json` 200 and identical to `apps/api/openapi.json` (115 paths); CORS preflight 204 with credentials. App `/config.json` 200 naming the API, `/` and `/setup` 200. Headless Chromium (Playwright 1.63.0): `/`, `/setup`, `/review`, `/campaigns`, `/results`, `/personas`, `/companies`, `/offers` at 375 or 1280 px all land on `/setup` (setup code to do, vault key done, BuildBase to do), no page errors, no sideways scroll, requests only to the two Workers. First-run setup on staging is not complete (BuildBase step).
- Local flow (`pnpm dev` + `pnpm seed:demo`, headless Chromium): signed in through the fake BuildBase; persona "Agency finance lead" (agent, calibration, suggestions) → campaign "Agency finance leads" (Running, nobody enrolled) → Review (James Holt, Ana Silva, Arjun Mehta) → approved James Holt into the campaign ("Enrolled James Holt") → the campaign lists him, stopped "Its sending domain is not ready" with 0 sent (the demo domain lacks DMARC, CR-078) → Results (270 sent, 8.1% replied, by persona, angle and step). No page errors, no 5xx, only localhost and the fake BuildBase reached. Dev servers stopped and `apps/api/.wrangler` restored from a copy, so local state is unchanged.
- Nothing deployed, no Cloudflare resource changed, no email sent, `CLF_ADMIN_TOKEN` not used, no setup code or secret read or written, nothing in `data/eval/` changed.
- 2026-11-19, approval: the owner approved G2 with the known gaps. Waived for G2: CL-GATE-02 (Workers Builds from the latest commit; `main` not yet updated), CL-GATE-03 (demo on staging, which stops at the BuildBase setup step), and under D-022 the real-data steps: `pnpm eval:real` on the owner's triage, drafting and fit sets and the 50-company `target-companies.csv` sample were not run because no real data exists yet in data/eval/. These stay owed before launch (G3). The owner also accepted the recommendations in docs/gates/G2.md for the open change requests.

## P3 Launch (weeks 12-15), gate T-070

### T-079 Settings and template screens

**Status:** done

Kind: frontend. Size: M. Features: F-035, F-036, F-039. Depends on: T-055.

The screens G2 found missing: the APIs exist, but a person cannot reach them in the app (CR-070, CR-071, CR-074, approved by the owner on 2026-11-19).

Steps:

1. Discovery settings (CR-071): a Settings > Discovery screen that turns Exa on or off for the workspace (the `discovery` settings section) and saves or forgets its key (`PUT` and `DELETE` of the provider key, `settings.update`, recent sign-in); the key is never shown back.
2. "Find companies" (CR-071): a panel on the import screen (`/companies/import`) that searches a discovery provider the workspace has turned on (`POST /v1/discovery/{provider}/search`), marks suggestions the workspace already has, and imports the picked domains with source `discovery`; with no provider on, it says how to turn one on.
3. Contact finding settings (CR-074): a Settings > Contact finding screen that turns Hunter (finder) and ZeroBounce (verifier) on or off (the `contact_finding` section), saves or forgets their keys (`/v1/contacts/providers/{provider}/key`, `settings.update`, recent sign-in), and sets whether risky addresses and free-mail addresses may be enrolled; both providers stay off until the workspace adds its own key.
4. "Start from a template" (CR-070): buttons on the persona and sequence screens (new persona, new sequence) that list the library's templates (`GET /v1/template-library/personas` and `/sequences`, filtered by industry) and start one (`POST /v1/template-library/{kind}/{id}/start`), then open the copy; an empty or unreachable library says so.
5. Demo templates in the fake BuildBase's Collections (`persona-templates` and `sequence-templates`) for `pnpm dev` and the screenshots, and the settings entries for the two new screens in the settings navigation.
6. Screenshots (D-024): save each new or changed screen (discovery settings, contact finding settings, the import screen with "Find companies", the template pickers on the persona and sequence screens), light and dark at 375 and 1280 px, to `docs/screenshots/<screen>/` through `pnpm screenshots`, and list them in the evidence.

Creates: `apps/app/src/routes/settings/discovery/**`, `apps/app/src/routes/settings/contact-finding/**`, `apps/app/src/routes/personas/components/template-picker/**`, `apps/app/src/routes/sequences/components/template-picker/**`, `apps/app/e2e/settings-providers.e2e.ts`, `apps/app/e2e/settings-providers-shots.ts`, `apps/app/e2e/templates.e2e.ts`, `apps/app/e2e/templates-shots.ts`

May edit: `apps/app/src/routes/settings/**`, `apps/app/src/routes/personas/**`, `apps/app/src/routes/sequences/**`, `apps/app/src/routes/companies/import/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/src/config/nav.ts`, `apps/app/test/**`, `apps/app/e2e/screenshots.ts`, `packages/testing/src/buildbase/**`, `packages/testing/src/seed/demo/**`, `docs/configuration.md` (the `discovery` and `contact_finding` sections and their keys; no variable is added, D-024)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-19: built and tested in jsdom and in Chromium against the real API Worker (local D1) and the fake BuildBase; no discovery, finder or verifier is ever called (search answers are given in the browser), no model, mail host or DNS is reached. No API change (openapi.json and the client unchanged: every route existed), no Cloudflare resource, runtime dependency or environment variable added (D-024). Files outside the lists, judgment calls and follow-ups: CR-082.
- Step 1 (CR-071): `/settings/discovery` (`apps/app/src/routes/settings/discovery/`): each discovery provider (Exa) with a Running / Needs a key / Off chip, what it does, its state in words, a "Use Exa" switch that saves the `discovery` section (`enabled`, with the loaded version), and add / replace / forget the key in a side sheet (`PUT`/`DELETE /v1/discovery/{provider}/key`); the key is shown only masked (`••••` and its last four), a refusal for an old sign-in says to sign in again.
- Step 2 (CR-071): "Find companies" on `/companies/import` (`companies/import/components/find-companies.tsx`): with no provider ready it says where an admin turns one on (link to Settings: discovery) and calls nothing; otherwise it searches the ready provider (`POST /v1/discovery/{provider}/search`), lists the suggestions with "Already in this workspace" ones disabled, and checks the picked domains through the import's own preview as `source: "discovery"`, then imports them.
- Step 3 (CR-074): `/settings/contact-finding`: "Addresses that may be enrolled" (switches for risky and free mail addresses, both off by default, saved to `contact_finding`), and Hunter (finder) and ZeroBounce (verifier) with the same switches and key sheet (`/v1/contacts/providers/{provider}/key`); both off until turned on with the workspace's key. A conflicting save (409) says so and reloads the section.
- Step 4 (CR-070): "Start from a template" on `/personas/new` and `/sequences/new`: a side sheet lists the library (`GET /v1/template-library/personas` / `sequences`), with an Industry filter from the playbooks on offer (`?industry=`), each template's description and a summary (job titles; emails and days); starting one (`POST /v1/template-library/{kind}/{id}/start`) opens the copy. An empty library, an unreachable one (`dependency.unavailable`, `buildbase.api_token_refused`) and a template gone from the library each say so.
- Step 5: `packages/testing/src/seed/demo/library-templates.ts`: three persona templates (Marketing agencies: "Agency finance lead", "Founder-led studio"; Bookkeeping: "Bookkeeping firm partner") and two sequence templates, stocked by `seedDemo()` into `persona-templates` and `sequence-templates` after the workspaces (ids unchanged), so `pnpm dev`, the browser checks and the screenshots have them; the e2e run proves the API accepts them. Settings page: a "Finding prospects" group with rows to the two new screens (`settings/discovery/components/prospecting-row.tsx`). `docs/configuration.md`: the `discovery` and `contact_finding` sections and their vault keys (no variable).
- Tests (jsdom): `test/settings-providers.test.tsx`: `AC-F036-3 the settings page leads to discovery and contact finding`, `AC-F036-3 Exa is off with no key until the workspace turns it on`, `AC-F036-3 saves the workspace's Exa key, shown only masked, and forgets it`, `CL-UI-03 a key that needs a recent sign-in says so`, `CL-UI-04 shows a problem when the providers cannot load`, `AC-F039-3 only valid addresses by default; risky and free mail addresses are allowed by choice`, `AC-F039-2 Hunter and ZeroBounce stay off until turned on, each with the workspace's own key`, `AC-F039-2 a provider turned on without a key says it does not run yet`, `CL-UI-03 a change someone else saved first is refused, said, and loaded again`, `CL-UI-04 shows a problem when contact finding cannot load`; `test/find-companies.test.tsx`: `AC-F036-3 with no discovery provider on, it says how to turn one on and searches nothing`, `AC-F036-3 searches Exa, marks companies already in the workspace and imports the picked ones from discovery`, `CL-UI-03 a search the provider refused says what happened`; `test/templates.test.tsx`: `AC-F035-2 lists the library's personas, filters by industry and opens the copy it starts`, `CL-UI-04 an empty library says so, and one BuildBase cannot serve says to try again`, `AC-F035-2 lists the library's sequences and opens the copy it starts`, `CL-UI-03 a template that left the library says to pick another`. `packages/testing/src/seed/demo/library-templates.test.ts`: `AC-F035-1 seedDemo stocks the library Collections the server content client reads`, `T-079 stocking the library leaves the demo workspaces' ids as they were`, `AC-F035-2 every demo sequence opens with a subject and every follow-up replies in its thread`.
- Tests (Chromium, `pnpm test:e2e`): `e2e/settings-providers.e2e.ts`: `AC-F036-3 every provider is off at first, and Find companies says how to turn one on`, `AC-F036-3 AC-F039-2 the admin turns providers on with the workspace's own keys, shown only masked`, `AC-F039-3 risky and free mail addresses are allowed only by choice, and the choice is kept`, `AC-F036-3 Find companies searches Exa and imports the picked suggestions from discovery`, `CL-UI-05 CL-UI-06 the screens pass axe ...`; `e2e/templates.e2e.ts`: `AC-F035-1 AC-F035-2 a persona started from the library opens as the member's own personal copy`, `AC-F035-2 a sequence started from the library opens at version 1`, `CL-UI-05 CL-UI-06 the pickers pass axe ...`.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 184, client 26, config 236, db 37, testing 104, ui 55; Workers: api 1004, db 11, testing 3; budgets API 952 of 3072 KB, app initial JS 242 of 250 KB). `pnpm test:e2e` green (ui 18, client 3, app 95 in 17 files). `pnpm screenshots` saved 320 screenshots.
- Screenshots (D-024), each 375 and 1280 px, light and dark: docs/screenshots/discovery/ (`off` every provider off, `key` adding Exa's key, `` Exa running): `discovery/off-375-light.png`, `discovery/off-375-dark.png`, `discovery/off-1280-light.png`, `discovery/off-1280-dark.png`, `discovery/key-375-light.png`, `discovery/key-375-dark.png`, `discovery/key-1280-light.png`, `discovery/key-1280-dark.png`, `discovery/375-light.png`, `discovery/375-dark.png`, `discovery/1280-light.png`, `discovery/1280-dark.png`; docs/screenshots/contact-finding/ (`off`, `` Hunter running and ZeroBounce on without a key): `contact-finding/off-375-light.png`, `contact-finding/off-375-dark.png`, `contact-finding/off-1280-light.png`, `contact-finding/off-1280-dark.png`, `contact-finding/375-light.png`, `contact-finding/375-dark.png`, `contact-finding/1280-light.png`, `contact-finding/1280-dark.png`; docs/screenshots/companies/ (`import-find` Exa's suggestions, one already in the workspace; `import` now shows "Find companies" off): `companies/import-find-375-light.png`, `companies/import-find-375-dark.png`, `companies/import-find-1280-light.png`, `companies/import-find-1280-dark.png`; docs/screenshots/personas/ (`template-picker`, `template-picker-industry`): `personas/template-picker-375-light.png`, `personas/template-picker-375-dark.png`, `personas/template-picker-1280-light.png`, `personas/template-picker-1280-dark.png`, `personas/template-picker-industry-375-light.png`, `personas/template-picker-industry-375-dark.png`, `personas/template-picker-industry-1280-light.png`, `personas/template-picker-industry-1280-dark.png`; docs/screenshots/sequences/ (`template-picker`): `sequences/template-picker-375-light.png`, `sequences/template-picker-375-dark.png`, `sequences/template-picker-1280-light.png`, `sequences/template-picker-1280-dark.png`. The other screens were saved again by the same run.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: no policy number (demo staff sizes and step waits go through named helpers; no new constant). 04 pass: answers are typed by the generated client from the API's zod schemas; stored section values are read defensively. 05 pass: no thrown strings; every failed request shows its problem. 06 pass: no logging; keys never rendered or logged. 07 pass (every file under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-082. 03 pass: new route folders (file routing), one settings row group, one panel on the import screen, one button on each new screen; no API feature touched. 04 pass: no provider is called from the app. 05 n/a (no D1 access). 06 n/a. 07 n/a. 08 pass: the API did not change.
- CL-TEST: 01 pass (AC-F035-1, AC-F035-2, AC-F036-3, AC-F039-2, AC-F039-3 named above). 02 pass: fake network in jsdom, fake BuildBase and local D1 in Chromium, fake keys; discovery answered in the browser. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass: nothing skipped or weakened; the companies fixture only gained the discovery list.
- CL-SEC: 01 pass: the screens use existing routes, each with its permission; key changes need `settings.update` and a recent sign-in (the screen says so when refused). 02 pass: keys go straight to the vault, shown only masked; fake keys only in tests and screenshots. 03 n/a. 04 pass: template, suggestion and provider text rendered as text by React. 05 n/a. 06 pass: no outside call (suggestions answered in the browser in e2e and screenshots).
- CL-UI: 01 pass (lint; @ce/ui components and existing classes only, no new CSS). 02 pass: no Letter or marker. 03 pass: sentence case, buttons name their action ("Add a key for Exa", "Start from …", "Check 2 picked companies"), problems say what to do. 04 pass: skeletons, empty state, problem notices (`CL-UI-04` tests). 05 pass: axe in jsdom and Chromium; labelled switches, fields and select. 06 pass: e2e at 375 and 1280 px in both themes, screenshots. 07 pass (all strings in en.json). 08 pass (data through `@ce/client` hooks only).
- Change requests: CR-082 raised (non-blocking).

### T-080 Campaign archive, claim release and cooldown

**Status:** done

Kind: fullstack. Size: S. Features: F-042. Depends on: T-055.

Archive a campaign, release its company claims, and apply COOLDOWN_AFTER_SEQUENCE_DAYS (CR-078, approved by the owner on 2026-11-19).

Steps:

1. Archive (CR-078): a campaign can be archived (`campaigns.launch`), which stops its running and held enrolments, keeps its results, and emits a new `campaign.archived` v1 event; an archived campaign cannot be launched, resumed or enrolled into. Add "Archive campaign" to the campaign screen.
2. Release claims (CR-078): archiving releases every company claim the campaign holds, in the same batch as the archive and its event, so another campaign may then enrol at those companies.
3. Cooldown (CR-078): through `enrollmentGuards`, a contact whose enrolment finished (completed or stopped) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago cannot join another campaign; the refusal names the date it may; the screens say so where they show the refusal.
4. Screenshots (D-024): save the changed campaign screen (an archived campaign, the archive confirmation), light and dark at 375 and 1280 px, to `docs/screenshots/campaigns/`, and list them in the evidence.

Creates: `apps/api/src/features/campaigns/archive/**`, `apps/api/src/features/campaigns/cooldown/**`

May edit: `apps/api/src/features/campaigns/**`, `apps/app/src/routes/campaigns/**`, `packages/core/src/events/campaign-catalog.ts`, `packages/db/src/schema/campaigns.ts` (columns added only, with a new migration), `apps/api/src/http/openapi/openapi.test.ts`, `apps/api/src/events/registry.test.ts`, `docs/permissions.md`, `apps/app/test/**`, `apps/app/e2e/campaigns.e2e.ts`, `apps/app/e2e/campaigns-shots.ts`, `packages/core/src/constants/table.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-19: built and tested against local D1, the recording Workflows, the fake BuildBase and, in Chromium, the real API and App Workers; no model, mail host, DNS or outside service is reached; no runtime dependency, Cloudflare resource or environment variable added (D-024). Files outside the lists and judgment calls: CR-083.
- Step 1 (archive): `campaigns.status` gains `archived`; migration `0025_campaign_archive.sql` adds `archived_at` and `archived_by` (columns only). `apps/api/src/features/campaigns/archive/` (`archiveCampaign`, `POST /v1/campaigns/{id}/archive`, `campaigns.launch`) archives a draft, running or paused campaign; `campaign.archived` v1 (topic `send`, ids only) in `packages/core/src/events/campaign-catalog.ts`; handler `campaigns.enrollments_stopped` (`enrollmentsStopper`, registered for `campaign.archived`) stops every running or held enrolment of its sequence (`enrollment.stopped` v1, `stopped_by_person`, the archiving member as actor) and wakes their Workflows; results are kept. An archived campaign answers 409 `campaign.wrong_state` to launch, pause, resume, archive and `PUT`, 409 `campaign.archived` to any enrolment (the campaigns' guard), and is never the review queue's automatic pick. API view gains `archivedAt`; openapi.json and the client regenerated. App: "Archive campaign" beside the primary action opens a confirmation dialog (`components/archive-campaign.tsx`); an archived campaign shows "Archived on <date>" instead of its launch checks, offers no action and keeps its sending rules read only; the list shows "Archived"; the approve dialog no longer offers archived campaigns.
- Step 2 (claims): the archive's batch holds the campaign update, the delete of its `company_claims` and `campaign.archived`; the handler also releases a claim an enrolment made while the archive committed.
- Step 3 (cooldown): `apps/api/src/features/campaigns/cooldown/` (`cooldownOf`, `assertNotCoolingDown`) is called from the campaigns' `enrollmentGuards` entry, after the do-not-contact and archived checks and before the company claim: an address whose enrolment in another sequence completed or stopped (not `not_started`) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago gets 409 `campaign.contact_cooling_down`, its message naming the day (`... may join another campaign from 2027-02-15.`) and `details.mayJoinAt`; the review and sequence screens show that message where they show the refusal.
- Tests (Workers): `archive/archive.test.ts`: `T-080 AC-F042-2 archives in one batch with its event and releases every company claim it holds`, `T-080 the archive handler stops the running and held enrolments, wakes them, and keeps their results`, `T-080 an archived campaign cannot be launched, resumed, changed, archived again or enrolled into`, `CL-SEC-01 archiving needs campaigns.launch, and an unknown campaign is not found`; `cooldown/cooldown.test.ts`: `T-080 a contact who finished a sequence cannot join another campaign until the cooldown ends, and the refusal names the day`, `T-080 only finished enrolments in another sequence count; one that never started does not`; `catalog.test.ts` (CL-EVENT-01/02/03 now include `campaign.archived` and its handler, redelivery skipped), `events/registry.test.ts`, `openapi.test.ts`, `packages/db/test/workers/migrations.test.ts`.
- Tests (jsdom, `apps/app/test/campaign-archive.test.tsx`): `T-080 Archive campaign says what happens, asks first and archives`, `CL-UI-03 a refused archive says what happened inside the dialog`, `T-080 an archived campaign says so, offers no action and keeps its rules read only`, `T-080 approving offers no archived campaign`, `T-080 a contact still cooling down is refused with the day they may join another campaign`.
- Tests (Chromium, `e2e/campaigns.e2e.ts`): `T-080 AC-F042-2 archiving asks first, stops the campaign and frees its company for another one` (the dialog passes axe; after the archive the other campaign is no longer warned off Copperleaf); the CL-UI-05/06 runs at 375 and 1280 px in both themes now include the archived campaign screen.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 189, client 26, config 236, db 37, testing 104, ui 55; Workers: api 1010, db 11, testing 3; budgets API 953 of 3072 KB, app initial JS 242 of 250 KB). `pnpm test:e2e` green (ui 18, client 3, app 96 in 17 files). `pnpm screenshots` saved 328 screenshots.
- Screenshots (D-024), light and dark at 375 and 1280 px, docs/screenshots/campaigns/ (`archive` the confirmation dialog, `archived` the archived campaign; the demo is seeded again afterwards): `campaigns/archive-375-light.png`, `campaigns/archive-375-dark.png`, `campaigns/archive-1280-light.png`, `campaigns/archive-1280-dark.png`, `campaigns/archived-375-light.png`, `campaigns/archived-375-dark.png`, `campaigns/archived-1280-light.png`, `campaigns/archived-1280-dark.png`. The other screens were saved again by the same run.
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: COOLDOWN_AFTER_SEQUENCE_DAYS from `@ce/core/constants`; no new policy number. 04 pass: route params and the handler's payload parsed with zod. 05 pass: AppError codes `campaign.archived`, `campaign.contact_cooling_down`. 06 pass: logger only, ids only. 07 pass (all files under FILE_MAX_LINES, kebab-case). 08 pass. 09 pass: no dependency.
- CL-ARCH: 01 pass (lint). 02 pass with CR-083. 03 pass: a route in the campaigns' route list, one handler line in the registry, the cooldown inside the campaigns' existing guard. 04 n/a. 05 pass: scoped repository only. 06 pass: the archive, claim release and event in one batch; enrolments stop from the handler, which emits `enrollment.stopped`. 07 pass: no timers; Workflows woken. 08 pass: only additions (a path, an enum value and a nullable field on the campaign answer, an event).
- CL-DATA: 01 pass (new migration, locked; journal appended). 02 pass: `campaigns` keeps its workspace columns and indexes. 03 pass: the cooldown reads `enrollments_workspace_address`, the release `company_claims_workspace_campaign`, the handler `enrollments_workspace_sequence`. 04 pass. 05 n/a.
- CL-EVENT: 01 pass (`campaign.archived` v1 in the catalog, test). 02 pass (ids only). 03 pass (redelivery skipped in `archive.test.ts`; `permanent` failures by default). 04 pass: the handler passes the event's correlation id and causes its stops. 05 pass: no payload changed; `enrollment.stopped` v1 reused with an existing reason.
- CL-SEC: 01 pass (`campaigns.launch`; tested; docs/permissions.md names the route). 02 n/a. 03 n/a. 04 pass: names rendered as text by React. 05 n/a. 06 pass.
- CL-TEST: 01 pass (T-080 and AC-F042-2 tests above). 02 pass: fakes and fake clock. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass: nothing skipped or weakened; the exact lists gained the new route, event, handler and migration.
- CL-UI: 01 pass (lint; @ce/ui and tokens only; one flex class). 02 pass. 03 pass: sentence case, "Archive campaign" / "Keep campaign", the dialog says exactly what happens, refusals say what happened. 04 pass (existing loading, empty and error states; refused archive in the dialog). 05 pass: axe in jsdom and Chromium. 06 pass: e2e and screenshots at 375 and 1280 px, both themes. 07 pass (en.json). 08 pass (`useArchiveCampaign`).
- Change requests: CR-083 raised (non-blocking).

### T-081 Angles in the real evaluation

**Status:** done

Kind: ai. Size: S. Features: F-040. Depends on: T-055.

Score angles with the real model in `pnpm eval:real` (CR-075, approved by the owner on 2026-11-19).

Steps:

1. Read the owner's angle cases from `data/eval/angles/*.jsonl`, in the format of `data/eval/synthetic/angles/checks.jsonl` (`--only=angles`, `--limit` and `--synthetic` as for the other parts).
2. Report the angle checker's accuracy on the labelled cases (code, no model), and, for each case's context, how many first emails the real model writes that pass every check first time, after the one regeneration, or end flagged.
3. Tests with a fake Workers AI binding, as the other parts have; no real service is called in tests.
4. Document the angle set format and `--only=angles` in docs/EVALUATION-DATA.md.

Creates: `apps/api/src/features/fit/eval/real/angles.ts`, `apps/api/src/features/fit/eval/real/angles.test.ts`

May edit: `apps/api/src/features/fit/eval/real/**`, `docs/EVALUATION-DATA.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-AI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-19: built and tested with a fake Workers AI binding; no model, Cloudflare API, real host or token is reached in tests, and nothing was run against staging (the owner runs `pnpm eval:real` from their own shell, D-024). No runtime dependency, Cloudflare resource, environment variable or screen added. No file outside the lists changed; judgment calls and a follow-up: CR-084.
- Step 1: `apps/api/src/features/fit/eval/real/angles.ts` (`evaluateAngles`); `run.ts` gains the part `angles` (`REAL_PARTS`, `RealSets.angles`, parsed with `parseAngleCases`, `--limit` applied); `main.ts` reads `data/eval/angles/*.jsonl` (or `data/eval/synthetic/angles/` with `--synthetic`); `--only=angles` works as for the other parts. Checked that `pnpm eval:real -- --only=angles --synthetic` loads its modules on Node and, without the two settings, stops asking for them.
- Step 2: the checker part scores each labelled answer against its context with `checkAngle` and `scoreAngleChecks` (as `pnpm verify` does; code, no model); the model part writes one first email per case's context with `writeAngle` (prompt `angles.first_email.v1`, the checks and one regeneration) and counts passed first time, after the regeneration, and flagged, with the checks failed on the last try and writings that got no answer by reason. `report.ts` prints `Angle checker: ...` and `First emails with the model: ...`.
- Step 3, tests (Workers, `apps/api/src/features/fit/eval/real/angles.test.ts`): `T-081 AC-F040-2 scores the angle checker on the labelled cases with code, asking no model for it`, `T-081 AC-F040-2 counts first emails that pass first time, after the one regeneration, or end flagged`, `T-081 says when there is no angle set or angles are skipped, asking nothing`; `fit/real-eval.test.ts` unchanged and green.
- Step 4: docs/EVALUATION-DATA.md gains "First-email angles, for gate G3" (the set format, checks, context changes and size) and `--only=angles` with what the report gives; the note that angles were not scored yet is gone.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 188, core 95, app 189, client 26, config 236, db 37, testing 104, ui 55; Workers: api 1013, db 11, testing 3; budgets API 953 of 3072 KB, app initial JS 242 of 250 KB). No e2e test or screenshot applies: no screen changed.
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: no policy number; ANGLE_MAX_REGENERATIONS and MODEL_INVALID_OUTPUT_RETRIES are read by the writer and runner. 04 pass: cases parsed with the angle case zod schema. 05 n/a. 06 pass: no logging; the report holds ids, counts and check names only. 07 pass (files under FILE_MAX_LINES). 08 pass. 09 pass: no dependency.
- CL-ARCH: 01 pass (lint). 02 pass (only listed files; CR-084). 03 pass: one more part beside triage, drafting and fit in the real evaluation. 04 n/a. 05 n/a: no D1. 06 n/a. 07 n/a. 08 pass: only additions (`RealSets.angles` optional, a part, a report section).
- CL-TEST: 01 pass (AC-F040-2 named; T-081 tests). 02 pass: fake binding, scripted answers, no real provider. 03 n/a. 04 pass (verify). 05 pass: no test skipped or weakened.
- CL-AI: 01 pass: the model is reached only through the Workers AI ModelProvider and the evaluation runner. 02 pass: the angle writer's versioned prompt `angles.first_email.v1`, unchanged. 03 pass: answers validated by the writer's zod schema; invalid output is asked again once, then counted as `invalid_output` (tested). 04 pass: the writer's prompt quotes the company, evidence and contact as untrusted data, unchanged. 05 pass: the synthetic angle set's floor still runs in `pnpm verify` (`angles/eval.test.ts`). 06 n/a: no workspace in the evaluation; the report prints calls and tokens.

### T-082 Webhook delivery log retention

**Status:** done

Kind: backend. Size: S. Features: F-048. Depends on: T-061, T-069.

Delete outgoing webhook deliveries, and any retry left with them, once they are older than a new retention constant (CR-090, CR-100; added at the owner's instruction on 2026-11-20, CR-101).

Steps:

1. Add `WEBHOOK_DELIVERY_RETENTION_DAYS` (and, if a run needs a bound, a per-run limit) to CONSTANTS.md and the constants module together.
2. Retention job: run from the existing every-minute Cron Trigger (a job in `apps/api/src/cron/index.ts`, no new schedule). It deletes each workspace's `webhook_deliveries` rows made more than WEBHOOK_DELIVERY_RETENTION_DAYS ago, first attempts and replays alike, with any `webhook_retries` row left for them, through the scoped repository. Finding the due workspaces needs an instance-wide schedule (as `tracking_expiry` does for opens and clicks): add it to `packages/db/src/schema/webhooks.ts` with a new migration, columns, tables and indexes added only.
3. The delivery log answers only what is kept; replaying a delivery that was deleted answers not found, as for an unknown id. Say how long the log is kept in docs/REFERENCE.md or the webhooks docs the API publishes.
4. Tests with the fake clock: a delivery older than the limit is deleted with its retry, a newer one and other workspaces' are kept, a run with nothing due does nothing, and one workspace failing does not stop the others.

Creates: `apps/api/src/features/webhooks-out/retention.ts`, `apps/api/src/features/webhooks-out/retention.test.ts`

May edit: `apps/api/src/features/webhooks-out/**`, `packages/db/src/schema/webhooks.ts` (added tables and indexes only, with a new migration), `packages/core/src/constants/table.ts`, `apps/api/src/cron/index.ts`, `apps/api/src/cron/outbox-sweep.test.ts` and `apps/api/src/observability/alerts.test.ts` (the exact job lists), `packages/db/test/workers/migrations.test.ts` (the exact table and migration lists), `docs/REFERENCE.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-20: built and tested against local D1 with the fake clock, the fake receiver and fake secrets; no outside service, Cloudflare resource, runtime dependency or environment variable added; nothing deployed. Files outside the lists and judgment calls: CR-102.
- Step 1: `WEBHOOK_DELIVERY_RETENTION_DAYS` (30 days, fixed) and `WEBHOOK_PURGE_WORKSPACES_PER_SWEEP` (10 workspaces, fixed) in CONSTANTS.md, `packages/core/src/constants/table.ts` and `index.ts`.
- Step 2: `apps/api/src/features/webhooks-out/retention.ts` (`purgeExpiredDeliveries`, `logExpiryEntry`): the new job `webhook_retention` in the every-minute Cron Trigger's job list (`apps/api/src/cron/index.ts`, after `webhook_retries`; no new schedule) takes the due workspaces from the new instance table `webhook_log_expiry` (`packages/db/src/schema/webhooks.ts`), deletes each one's deliveries made more than WEBHOOK_DELIVERY_RETENTION_DAYS ago (first attempts, replays and tests) through its scoped repository, then any `webhook_retries` row left for them, and schedules the workspace again at its oldest remaining delivery plus the retention (one retention period on when none is left). `deliverOnce` (`send.ts`) adds the workspace's schedule row (insert, ignoring conflicts) in the delivery's own batch. Migration `0031_webhook_retention.sql` (generated, locked; journal and snapshot formatted) adds the table, its index and `webhook_deliveries_workspace_created`, and backfills one row per workspace that already has deliveries.
- Step 3: a deleted delivery is no longer listed and replaying it answers 404 `webhook.not_found`, as for an unknown id (tested); docs/REFERENCE.md gains "Webhook delivery log". No route or API change (openapi.json unchanged).
- Tests (Workers, `apps/api/src/features/webhooks-out/retention.test.ts`): `T-082 AC-F048-1 deletes deliveries older than WEBHOOK_DELIVERY_RETENTION_DAYS (30) with their retries, and keeps newer ones`, `T-082 other workspaces' deliveries are kept until their own time`, `T-082 AC-F048-2 a replay is kept for its own time, and a deleted delivery can no longer be replayed`, `T-082 one workspace that cannot be purged does not stop the others`; the exact job lists in `cron/outbox-sweep.test.ts` and `observability/alerts.test.ts`, the table and migration lists in `packages/db/test/workers/migrations.test.ts` and the table count in `packages/db/test/repository.test.ts` gained the new entries. The backfill was also run on a migrated SQLite database with sample deliveries (two workspaces scheduled at their oldest delivery).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 229, app 195, client 26, config 262, core 99, db 39, site 19, testing 109, ui 55; Workers: api 1201, db 11, testing 3; scripts 9; budgets API 1127 of 3072 KB, app initial JS 245 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: the retention and per-run limit from `@ce/core/constants`; the backfill SQL holds no policy number. 04 n/a (no new boundary). 05 pass: a workspace that fails is logged with its code and kind and tried again at the next run (tested); no thrown strings. 06 pass: logger only, ids and counts only. 07 pass (files under FILE_MAX_LINES, kebab-case). 08 pass. 09 pass: no dependency.
- CL-ARCH: 01 pass (lint). 02 pass with CR-102. 03 pass: one job line in the cron registry, one table in the webhooks schema file; the feature's own files otherwise. 04 n/a. 05 pass: scoped repository only (workspace repository for deliveries, instance repository for the schedule and retries). 06 pass: deleting old log rows is not a state change others react to; no event. 07 pass: no timers; the Cron Trigger runs it. 08 pass: no route, field or event changed.
- CL-DATA: 01 pass (new migration only, locked; journal appended, snapshot added). 02 pass: `webhook_log_expiry` has workspace_id (null, instance-wide), created_at, updated_at and an index starting with workspace_id. 03 pass (EXPLAIN QUERY PLAN): the due select uses `webhook_log_expiry_workspace_due`, the delete and the oldest-delivery select use `webhook_deliveries_workspace_created`, the retry delete uses `webhook_retries_workspace_due` over the small instance table. 04 pass: no new id. 05 n/a.
- CL-SEC: 01 n/a (no route). 02 pass: no secret; delivery bodies hold ids only. 03 n/a. 04 n/a. 05 pass: the log now keeps less. 06 pass: no outside call.
- CL-TEST: 01 pass (AC-F048-1, AC-F048-2 and T-082 tests above). 02 pass: fake clock, receiver and secrets, local D1. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass: nothing skipped or weakened; exact lists kept exact.
- Change requests: CR-102 raised (non-blocking).

### T-083 Streaming workspace export

**Status:** done

Kind: backend. Size: M. Features: F-052. Depends on: T-065, T-069.

Build the workspace export zip without holding it all in memory, and check its size (CR-094, CR-100; added at the owner's instruction on 2026-11-20, CR-101).

Steps:

1. Write the export zip to R2 as a multipart upload: read each table page by page and the raw messages one at a time, add them to the zip as they are read, and upload each part when it reaches R2's part size, so the Worker never holds the whole archive. The zip stays the same format (files, paths and contents) as today's, so the existing export tests and the download keep passing.
2. Size check: add the export's size limit (and R2's part size, if it is a policy number) to CONSTANTS.md and the constants module together. An export that would pass the limit stops, aborts its multipart upload so no partial object is left, and is recorded as failed with a clear reason the export's status and `export.completed`'s failure answer (a new reason value, the meaning of the others unchanged).
3. A failure part way (a table read, a part upload) aborts the upload and leaves the export retryable, as it is now.
4. Tests with Miniflare's R2: a multi-part export round-trips to the same zip as a one-part one; the size limit fails cleanly with no object left; an upload cut short is aborted. Memory use is shown by a test that builds an export larger than one part from many rows without building it in one buffer.

Creates: `apps/api/src/features/data-rights/stream/**`

May edit: `apps/api/src/features/data-rights/**`, `packages/core/src/events/data-rights-catalog.ts` (a new failure reason only), `packages/core/src/constants/table.ts`, `apps/api/src/http/openapi/openapi.test.ts`, `docs/REFERENCE.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA, CL-EVENT.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-20: built and tested against Miniflare's R2 and local D1 with fake rows; no outside service, Cloudflare resource, runtime dependency or environment variable added; nothing deployed. Judgment calls: CR-103.
- Step 1: `apps/api/src/features/data-rights/stream/zip-stream.ts` (`StreamingZip`: each file read chunk by chunk, CRC-32 and `deflate-raw` as it goes, entries with data descriptors, `manifest.json` written last and listed first so the listing order is as before; no ZIP64, `data_rights.export_too_large` past it as before) and `stream/multipart.ts` (`MultipartSink`: bytes gathered into one EXPORT_PART_BYTES part and uploaded when full, every part but the last the same size, as R2 asks). `writeExport` (`export.ts`) reads each table EXPORT_READ_ROWS rows at a time, compresses each page as it is read and completes the upload at the end; the export job (`export-job.ts`) is unchanged but for passing the limits. Same files, paths and contents (the existing export tests and download pass unchanged; the two R2 stand-ins now fail `createMultipartUpload` instead of `put`). The zip opens in Python's `zipfile` and Info-ZIP `unzip -t`.
- Step 2: `EXPORT_MAX_BYTES` (1 GiB) and `EXPORT_PART_BYTES` (8 MiB), both fixed, in CONSTANTS.md, `packages/core/src/constants/table.ts` and `index.ts`. Past the limit the write is refused with the new `data_rights.export_over_limit` (permanent, 422), the upload aborted and the export recorded failed with that code in its status and in `export.completed`'s `failureCode` (named in the catalog's comment; the other values unchanged).
- Step 3: any failure after the upload starts (a table read, a part upload, the limit) aborts the upload and rethrows; a retryable one leaves the export pending to be tried again, as before.
- Tests (Workers, `apps/api/src/features/data-rights/stream/stream.test.ts`): `AC-F052-1 uploads an export larger than one part in parts, never as one buffer, and it reads back whole` (16,000 rows of incompressible text, 5 MiB parts: several parts, all but the last exactly one part, no `put`), `AC-F052-1 a multi-part export is the same zip as a one-part one`, `AC-F052-1 an export past its size limit stops, aborts its upload and leaves no object`, `AC-F052-1 an upload or a table read cut short is aborted and the export can be tried again`, `AC-F052-1 the export job records an export past its limit as failed, with its reason, and keeps nothing`; `export.test.ts` and `zip.test.ts` pass as before.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 229, app 195, client 26, config 262, core 99, db 39, site 19, testing 109, ui 55; Workers: api 1206, db 11, testing 3; scripts green; budgets API 1128 of 3072 KB, app initial JS 245 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: both sizes from `@ce/core/constants`; the zip format's own numbers are named constants. 04 pass: the event payload parsed as before. 05 pass: AppError `data_rights.export_over_limit`; no thrown strings. 06 pass: logs carry counts and codes only. 07 pass (files under FILE_MAX_LINES, kebab-case). 08 pass. 09 pass: no dependency.
- CL-ARCH: 01 pass (lint). 02 pass with CR-103 (new code in `data-rights/stream/`; the edited files are in the task's lists). 03 pass: no registry or other feature touched; one comment in the data rights catalog. 04 pass: R2 through its Workers binding, as before. 05 pass: scoped repository only. 06 pass: the row and `export.completed` are written in the handler's batch, as before. 07 pass: no timers; the queue runs the job. 08 pass: no route, field or event removed or renamed (openapi.json unchanged).
- CL-DATA: 01 n/a (no migration). 02 n/a (no table). 03 pass: the reads are T-065's paged selects. 04 n/a (no new id). 05 pass: the zip goes to R2 at `exports/<workspace>/<id>.zip` as documented; an aborted upload leaves no object.
- CL-EVENT: 01 n/a (no new event type). 02 pass: ids, counts and codes only. 03 pass: the job stays idempotent (a ready export is skipped on redelivery, tested in `export.test.ts`); a retryable failure retries, a permanent one fails the export. 04 pass: `followUp` carries correlation and causation as before. 05 pass: `export.completed` keeps version 1 and its schema; `failureCode` gains a value.
- CL-SEC: 01 pass: routes unchanged (data.export, recent sign-in). 02 pass: secret columns still left out; no secret in code or tests. 03 n/a. 04 n/a. 05 n/a. 06 pass: R2 only.
- CL-TEST: 01 pass (AC-F052-1 tests above). 02 pass: Miniflare R2 and fake rows. 03 n/a. 04 pass (coverage thresholds in verify). 05 pass: nothing skipped or weakened.
- Change requests: CR-103 raised (non-blocking).

### T-084 HubSpot settings screen

**Status:** done

Kind: frontend. Size: S. Features: F-048. Depends on: T-062, T-079.

A Settings > CRM screen for the optional HubSpot adapter, which today an admin can reach only through the API (CR-091; added at the owner's instruction on 2026-11-20, CR-101).

Steps:

1. A lazy-loaded `/settings/crm` route (it must not grow the app's initial JS, which is near its budget): HubSpot with a Running / Needs a key / Off chip and what it does; save, replace or remove the workspace's HubSpot token in a side sheet (`PUT` and `DELETE /v1/crm/hubspot/key`, `settings.update`, recent sign-in), shown only masked, never shown back.
2. A "Use HubSpot" switch that saves the `crm` settings section with its loaded version; a conflicting save says so and reloads.
3. "Import do-not-contact list": runs the existing do-not-contact import route and says how many companies and addresses were added, or why it could not run (no token, HubSpot refused the token, HubSpot unreachable).
4. A row in the settings page's groups leading to the screen, and the strings in en.json.
5. Screenshots (D-024): the screen off, with the token sheet open, and running, light and dark at 375 and 1280 px, to `docs/screenshots/crm/` through `pnpm screenshots`, listed in the evidence.

Creates: `apps/app/src/routes/settings/crm/**`, `apps/app/e2e/settings-crm.e2e.ts`, `apps/app/e2e/settings-crm-shots.ts`

May edit: `apps/app/src/routes/settings/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/test/**`, `apps/app/e2e/screenshots.ts`, `packages/testing/src/buildbase/**`, `docs/configuration.md` (the `crm` section and its key; no variable is added, D-024)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-20: built and tested in jsdom against the fake API and in Chromium against the browser checks' stack (the real API Worker under `wrangler dev` and the fake BuildBase); HubSpot was never called (the import is answered in the browser as the API would after asking a fake HubSpot; the not-running answer comes from the real API, which asks HubSpot nothing). Fake tokens only. No Cloudflare resource created or changed, CLF_ADMIN_TOKEN not used; no variable, secret, constant, event, migration or dependency added. Judgment calls and the bundle follow-up: CR-104.
- Step 1: `apps/app/src/routes/settings/crm/` (`index.tsx`, `queries.ts`), a lazy route (its own chunk through autoCodeSplitting): HubSpot's row with the Running / Needs a key / Off chip, what it does and its masked key, and the token side sheet (save, replace, forget through `PUT` and `DELETE /v1/crm/hubspot/key`), reusing Settings: discovery's outside-provider row, sheet and problem notice; the token is never shown back. Step 2: "Use HubSpot" saves the `crm` section with its loaded version, keeping HubSpot's pipeline and stage (`withCrm`); a conflict says so and reloads. Step 3: `components/import-dnc.tsx`, "Import do-not-contact list" with the counts, or why it could not run (`crm.not_enabled`, `crm.key_refused`, `crm.unavailable`, `crm.bad_answer`, `auth.forbidden`). Step 4: a "CRM" group on the settings page (`components/crm-row.tsx`, one line in `settings/index.tsx`), 20 strings in en.json, the `crm` section and its key in `docs/configuration.md`; `route-tree.gen.ts` regenerated.
- Tests, unit (`apps/app/test/settings-crm.test.tsx`, 12): `AC-F048-4 the settings page leads to the CRM screen`, `AC-F048-4 HubSpot is off with no token until the workspace turns it on with its loaded version`, `AC-F048-4 turned on without a token, HubSpot needs a key; turned off, the rest of the section is kept`, `AC-F048-4 saves the workspace's HubSpot token in a side sheet, shown only masked, and removes it`, `CL-UI-03 a token that needs a recent sign-in says so`, `CL-UI-03 a change someone else saved first is refused, said, and loaded again`, `AC-F048-4 importing the do-not-contact list says how many domains were added`, `AC-F048-4 an import that cannot run says why` (not enabled, key refused, unavailable, forbidden), `CL-UI-04 shows a problem when the CRMs cannot load`.
- Browser (Chromium, `apps/app/e2e/settings-crm.e2e.ts`, 5 passed): `AC-F048-4 HubSpot is off at first, and an import says it is not running`, `AC-F048-4 the admin turns HubSpot on with the workspace's own token, shown only masked, and it is kept`, `AC-F048-4 an import says how many domains it added, or that HubSpot refused the token`, `AC-F048-4 removing the token stops HubSpot until a new one is saved`, `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`.
- Screenshots (`pnpm screenshots`, D-024; `apps/app/e2e/settings-crm-shots.ts`), light and dark at 375 and 1280 px: docs/screenshots/crm/ (`off-*`, `key-*` with the token sheet open, `running-*` with an import's counts); docs/screenshots/settings/ re-rendered with the new CRM row (page and profile); the other re-renders differed only in rendering and were not kept.
- `TURBO_FORCE=true pnpm verify` green (budgets: API 1129 of 3072 KB, app initial JS 246 of 250 KB gzip; the screen's code is a lazy chunk, its strings in en.json add about 0.5 KB, CR-104), including `packages/config/test/plan-tracking.test.js`.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers). 04 pass (answers parsed by `@ce/client`). 05 pass (problems shown by code with the reference). 06 n/a (no logging). 07 pass (files under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-104 (files in the task's lists and always-editable only). 03 pass: one settings row and the route folder (route tree generated). 04 n/a (no provider SDK). 05-07 n/a (no D1, events or mailbox work). 08 pass (no API change).
- CL-TEST: 01 pass (AC-F048-4's screen named by tests). 02 pass (fake API, fake BuildBase, import answered in the browser; no real HubSpot). 03 n/a (no adapter change). 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened).
- CL-SEC: 01 pass: the routes keep their guards (`settings.update` and recent sign-in for the token, `campaigns.launch` for the import); the screen says when either is missing. 02 pass: the token goes only to the API, is never shown back (only masked, checked in unit and browser tests), and the input is a password field without autocomplete. 03-05 n/a. 06 pass: HubSpot only through the existing adapter, off until the workspace adds its own token.
- CL-UI: 01 pass (only @ce/ui components and existing classes). 02 pass. 03 pass: sentence case, buttons name their action, each failure says what happened and what to do. 04 pass: loading skeleton, error notice, the off state; the import's result and failures. 05 pass (axe clean in unit tests and in both themes at 375 and 1280 px; every control labelled). 06 pass (screenshots, no sideways scroll). 07 pass (strings in en.json). 08 pass (`@ce/client` hooks only).
- Change requests: CR-104 raised (non-blocking).

### T-085 Tracking domain removal safety

**Status:** done

Kind: fullstack. Size: S. Features: F-045. Depends on: T-060, T-069.

Keep unsubscribe links sent through a tracking domain working after the domain is removed, and warn before removal (CR-089, CR-100; added at the owner's instruction on 2026-11-20, CR-101).

Steps:

1. Removing a tracking domain keeps a record of its hostname for its workspace (with when it was removed) instead of forgetting it, so the host router still answers `/u/` on that hostname, for that workspace's tokens only, until the emails sent through it age out (a new constant in CONSTANTS.md and the constants module together, with the reason for its value). Opens and clicks (`/o/`, `/c/`) on a removed hostname stay off, as now. The record is deleted by an existing cron job once it has aged out; columns or tables added only, with a new migration.
2. A hostname kept this way cannot be added by another workspace until it ages out; the same workspace adding it again picks it back up.
3. The tracking domains screen's removal confirmation says that unsubscribe links already sent keep working for that time, and that the hostname's DNS record must stay pointed at Cloudflare for them to keep working.
4. Screenshots (D-024): the removal confirmation, light and dark at 375 and 1280 px, to `docs/screenshots/tracking-domains/`, listed in the evidence.

Creates: `apps/api/src/features/tracking-domains/removed/**`

May edit: `apps/api/src/features/tracking-domains/**`, `apps/api/src/features/suppression/hosts/**`, `packages/db/src/schema/tracking-domains.ts` (added columns and tables only, with a new migration), `packages/core/src/constants/table.ts`, `apps/api/src/cron/index.ts`, `apps/api/src/cron/outbox-sweep.test.ts` and `apps/api/src/observability/alerts.test.ts` (the exact job lists), `packages/db/test/workers/migrations.test.ts`, `apps/app/src/routes/settings/tracking-domains/**`, `apps/app/test/**`, `apps/app/e2e/tracking-domains.e2e.ts`, `apps/app/e2e/tracking-domains-shots.ts`, `docs/DOMAINS.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-20: built and tested against the fake Cloudflare for SaaS API, a fake clock and fake MASTER_KEYs (Workers tests), the fake API (jsdom) and the browser checks' stack. No Cloudflare resource created or changed, CLF_ADMIN_TOKEN not used, no email sent; no variable, secret, event or dependency added. Judgment calls, files outside the lists and a follow-up: CR-105.
- Step 1: `packages/db/src/schema/tracking-domains.ts` gains two nullable columns on `tracking_hostnames` (`removed_at`, `custom_hostname_id`; migration `0032_tracking_removed_hostnames.sql`, columns only). `apps/api/src/features/tracking-domains/removed/` (`kept.ts`, `index.ts`): removing a domain that was ever active (`changes.ts`) keeps its hostname entry and its Cloudflare custom hostname, `removed_at` set and `due_at` at the end of the new constant `TRACKING_DOMAIN_REMOVED_KEEP_DAYS` (90 days: three times the 30 days CAN-SPAM requires an opt-out to work, counted from removal; CONSTANTS.md and the constants module). The host router (`router.ts`) marks such a host `removed` and serves only `/u/` on it; the unsubscribe handler accepts only its workspace's tokens; `/`, `/robots.txt`, `/o/`, `/c/` are 404. The existing `tracking_domains` cron job (`recheck.ts`) lets a due kept hostname go: deletes the custom hostname, then the entry (Cloudflare down: tried again after TRACKING_DOMAIN_RECHECK_HOURS); the cron job lists are unchanged. A domain never active is forgotten at once, as before. Step 2: `addTrackingDomain` refuses a kept hostname to other workspaces (`tracking_domain.already_added`) and lets the same workspace pick it back up, reusing the kept custom hostname. Step 3: the removal confirmation (`trackingDomains.removeText`, with `{days}` from the constant) says tracked links stop working and unsubscribe links keep working for 90 days as long as its CNAME record still points to Cloudflare; the remove route's description and `apps/api/openapi.json` say the same. docs/DOMAINS.md tells operators to leave kept custom hostnames alone.
- Tests, Workers (`apps/api/src/features/tracking-domains/removed/removed.test.ts`, 5, through the Worker's own `fetch` and host router): `T-085 removing an active domain keeps its hostname and custom hostname for TRACKING_DOMAIN_REMOVED_KEEP_DAYS`, `T-085 a removed domain's hostname answers its workspace's unsubscribe links only; opens, clicks and the root stay off`, `T-085 another workspace cannot add a kept hostname; the same workspace adding it again picks it back up`, `T-085 the tracking_domains job lets a kept hostname go once TRACKING_DOMAIN_REMOVED_KEEP_DAYS have passed`, `T-085 removing a domain that never became active forgets it at once`; T-057 and T-060 tracking domain and tracking host tests unchanged and passing; `packages/db/test/workers/migrations.test.ts` gains the migration.
- Tests, unit (`apps/app/test/tracking-domains.test.tsx`): `T-085 the removal confirmation says unsubscribe links keep working, and that the CNAME must stay`.
- Browser (Chromium, `apps/app/e2e/tracking-domains.e2e.ts` and `unsubscribe.e2e.ts`, 8 passed): new `T-085 removing the domain warns first; its unsubscribe links keep working, while opens, clicks and the root stop` (removes through the screen, then unsubscribes through the removed hostname in the browser).
- Screenshots (`pnpm screenshots`, D-024; `apps/app/e2e/tracking-domains-shots.ts`): the removal confirmation, light and dark at 375 and 1280 px: docs/screenshots/tracking-domains/remove-375-light.png, remove-375-dark.png, remove-1280-light.png, remove-1280-dark.png. The other re-renders were not kept.
- `TURBO_FORCE=true pnpm verify` green (budgets: API 1129 of 3072 KB, app initial JS 246 of 250 KB gzip), including `packages/config/test/plan-tracking.test.js`.
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass (the keep period is `TRACKING_DOMAIN_REMOVED_KEEP_DAYS`, in CONSTANTS.md and the module together). 04 pass (Cloudflare answers parsed by the existing client). 05 pass (errors by code). 06 pass (a kept hostname that cannot be let go is logged by code, no secrets). 07 pass. 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries; `removed/` imports the suppression feature's `headers.ts` for the `/u` prefix, not its index). 02 pass with CR-105 (`apps/api/openapi.json`, generated migration meta). 03 pass (the router's existing `trackingHostRoutes`; the existing cron job). 04 pass (Cloudflare only through the existing SaaS client). 05 pass (instance-scoped `forInstance()` reads and writes of `tracking_hostnames`, workspace-scoped domain rows). 06 pass (no state others react to; audit entry in the same batch). 07 n/a. 08 pass (no endpoint or field removed; one description changed).
- CL-TEST: 01 pass (each step named by T-085 tests). 02 pass (fake Cloudflare, fake clock, fake keys). 03 n/a. 04 pass. 05 pass (no test weakened or skipped).
- CL-SEC: 01 pass (routes unchanged, `settings.update` to remove). 02 pass (no secret written; tokens are test-made). 03 n/a. 04 pass (unsubscribe pages unchanged, fixed text). 05 n/a. 06 pass (Cloudflare only).
- CL-UI: 01-02 pass (existing ConfirmDialog). 03 pass (the confirmation says what stops, what keeps working, for how long and what to keep). 04 n/a (no new state). 05 pass (axe clean on the open dialog in jsdom; the screen's axe check in both themes at 375 and 1280 px). 06 pass (screenshots). 07 pass (one string changed in en.json, no new key). 08 pass.
- CL-DATA: 01 pass (new migration only, guard green). 02 pass (no new table; `tracking_hostnames` keeps its workspace_id index). 03 pass (the router reads by primary key; the job by the existing `(workspace_id, due_at)` index). 04 pass (no new ids). 05 n/a.
- Change requests: CR-105 raised (non-blocking).

### T-086 Mail server answer size cap

**Status:** done

Kind: adapter. Size: S. Features: F-020. Depends on: T-026, T-069.

Cap how much a mail server's answer may grow, so a broken or hostile SMTP or IMAP server cannot fill the Worker's memory (CR-100; added at the owner's instruction on 2026-11-20, CR-101).

Steps:

1. Add the largest SMTP reply and the largest IMAP answer (a line, and a literal) the adapter reads to CONSTANTS.md and the constants module together, sized above the largest message the product sends or reads, with the reason for the values.
2. In `packages/adapters/src/mail/smtp-imap`, stop reading and close the connection when an answer passes its cap, with a clear `AppError` (a new stable code, its message naming the server and that its answer was too large, never the answer itself), which the mailbox's sync and send already report as a failure.
3. Tests with the fake socket: an answer just under each cap is read; one over it fails with the new code and closes the socket; a large literal in small chunks stays linear (the existing test).

Creates: `packages/adapters/src/mail/smtp-imap/limits.ts`, `packages/adapters/src/mail/smtp-imap/limits.test.ts`

May edit: `packages/adapters/src/mail/smtp-imap/**`, `packages/core/src/constants/table.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed

Evidence:

- 2026-11-20: built and tested against fake sockets only; no mail server reached, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource touched; no variable, secret, event or dependency added. Judgment calls and a follow-up: CR-106.
- Step 1: `SMTP_REPLY_MAX_BYTES` (64 KiB), `IMAP_LINE_MAX_BYTES` (8 MiB), `IMAP_LITERAL_MAX_BYTES` (50 MiB) and `IMAP_ANSWER_MAX_BYTES` (64 MiB) in CONSTANTS.md (Sync, each with its reason), `packages/core/src/constants/table.ts` and `index.ts` together.
- Step 2: `packages/adapters/src/mail/smtp-imap/limits.ts`: the new code `mail.answer_too_large` (retryable, 502; message names the server's host and the cap, details `server` and `limitBytes`, never the answer) and `AnswerBudget`, one per answer. `connection.ts`: `readLine` stops once a line cannot end within its budget, `readBytes` refuses a literal over its budget from its announced size before reading any of it, and either closes the socket first; a literal larger than the buffer is read straight into its own array. `smtp/session.ts` gives each reply one budget; `imap/session.ts` each greeting, continuation wait and command answer.
- Tests (`packages/adapters/src/mail/smtp-imap/limits.test.ts`, 8, fake sockets): `reads a reply of exactly SMTP_REPLY_MAX_BYTES, its lines and CRLFs together`, `closes the connection on a reply one byte over, with mail.answer_too_large`, `stops reading a line that never ends soon after it passes the cap`, `reads a line of exactly IMAP_LINE_MAX_BYTES`, `closes the connection on a line one byte longer, with mail.answer_too_large`, `reads a literal of exactly IMAP_LITERAL_MAX_BYTES sent in small chunks`, `refuses a literal one byte larger before reading any of it`, `closes the connection when one answer's literals together pass IMAP_ANSWER_MAX_BYTES`. The existing `connection.test.ts` (T-069) still reads a 4 MB literal in 1 KB chunks in linear time (about 0.1 s); the contract suite and adapter tests unchanged and green.
- `TURBO_FORCE=true pnpm verify` green (budgets: API 1131 of 3072 KB, app initial JS 246 of 250 KB gzip), including `packages/config/test/plan-tracking.test.js`. The first run timed out once in `apps/app/test/inbox-composer.test.tsx` (AC-F030-2's toast, 10.6 s under load; the app is untouched); it passed alone and in the full rerun.
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass (the four caps from `@ce/core/constants`; `CRLF_BYTES` is a protocol fact). 04 pass (answers still checked by the sessions' parsers). 05 pass (AppError with a stable code; the connection is closed, not swallowed). 06 pass (nothing logged; the error holds no answer bytes). 07 pass. 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass (only `smtp-imap/**` and the constants changed; CR-106). 03 pass (no registry change needed). 04 pass (mail servers reached only from `packages/adapters`). 05-08 n/a (no D1, events, coordinator or API change).
- CL-TEST: 01 n/a (no acceptance criterion; tests named by step). 02 pass (fake sockets, no real server). 03 pass (contract suite green). 04 pass. 05 pass (no test weakened or skipped; `connection.test.ts` only passes the budget).
- CL-SEC: 01 n/a. 02 pass (no secret written; fake hosts). 03 n/a. 04 pass (a hostile server's answer is bounded and never echoed into errors). 05 n/a. 06 pass (no new outside call).
- Change requests: CR-106 raised (non-blocking).

### T-087 Deployment settings screen

**Status:** done

Kind: fullstack. Size: M. Features: F-009, F-012. Depends on: T-057, T-064, T-078, T-079.

One screen where an instance admin sees and changes every first-run setup section after setup, and tests each one on its own (added at the owner's instruction on 2026-11-20, CR-107).

Steps:

1. A lazy-loaded `/settings/deployment` route (it must not grow the app's initial JS, which is near its budget; its strings may load with the route, CR-107), for instance admins only, linked from Settings' instance group and from the setup page once setup is complete. It shows each setup section as its own card with what is saved now: BuildBase connection (server URL, organisation id, client id, client secret and org API token, the two secrets only masked), the app addresses, BuildBase's webhook signing secret (masked), the vault (MASTER_KEY), and the other instance-level sections that exist: the AI Gateway, Cloudflare for SaaS for tracking domains and the billing mode. Sections that already have a screen (AI Gateway on Settings: models, Cloudflare for SaaS on Settings: tracking domains) link to it instead of repeating its form.
2. Editing after setup, reusing the setup page's components where they fit: BuildBase's details, where a blank secret keeps the saved one (replace-only, never shown back) and the credential test of first-run setup runs before anything is saved; the app addresses (the existing setup route); the webhook secret (the existing route); the billing mode (the existing instance settings route, with its loaded version).
3. A "Test" button on each card that runs a live check and says pass or fail with a clear reason, and a "Test all" button: the vault opens with MASTER_KEY; BuildBase accepts the saved details (first-run setup's credential test, with the saved secrets); the org API token reads the organisation's workspaces (the read the provisioning backfill uses); the app address calling the API is one it allows; the webhook secret is saved and a payload signed with it passes the webhook's own signature check; the tracking domains' Cloudflare token still reads its zone; the AI Gateway and billing mode are read and valid. A check never changes anything.
4. A "Run provisioning backfill" button (`POST /v1/provisioning/backfill`) that says how many workspaces were provisioned and skipped, or why it could not run.
5. API routes under `/v1/deployment`: read the sections (`instance_settings.read`, secrets only masked), run one check (`instance_settings.read`), and save BuildBase's details with kept secrets (`instance_settings.update`, recent sign-in, audited through the settings and vault changes); `apps/api/openapi.json` and the generated client regenerated; docs/permissions.md updated.
6. Screenshots (D-024): the screen as loaded and with every test's result shown, light and dark at 375 and 1280 px, to `docs/screenshots/deployment/` through `pnpm screenshots`, listed in the evidence.

Creates: `apps/api/src/platform/deployment/**`, `apps/api/src/http/routes/deployment/**`, `apps/app/src/routes/settings/deployment/**`, `apps/app/e2e/deployment.e2e.ts`, `apps/app/e2e/deployment-shots.ts`

May edit: `apps/api/src/http/routes/index.ts` (the route registration), `apps/api/src/platform/setup/**`, `apps/api/src/features/tracking-domains/index.ts` and `apps/api/src/features/tracking-domains/cloudflare/**` (an exported zone check), `apps/api/openapi.json`, `packages/client/src/generated/**`, `apps/app/src/routes/settings/**`, `apps/app/src/routes/setup/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/test/**`, `apps/app/e2e/screenshots.ts`, `packages/testing/src/buildbase/**`, `docs/permissions.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-20: built and tested against the fake BuildBase, a fake Cloudflare for SaaS API, fake MASTER_KEYs and a fake clock (Workers tests), the fake API (jsdom) and the browser checks' stack (the real API Worker under `wrangler dev`, the fake BuildBase and the e2e fake Cloudflare). Fake values only; no real BuildBase or Cloudflare called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed; no variable, secret, event, migration, constant or dependency added. Files outside the lists and judgment calls: CR-108.
- Step 1: `apps/app/src/routes/settings/deployment/` (`index.tsx`, `queries.ts`, `components/`), its own lazy chunk (autoCodeSplitting) with its own words (`components/messages.json`, `dt()`; CR-108 (2a)); for instance admins only (others are told so and nothing is read). Sections: Vault key, BuildBase connection, App addresses, Webhook signing secret, Workspace provisioning, AI Gateway and Tracking domains (shown, linked to Settings: models and Settings: tracking domains), Billing. A "Deployment" row in Settings' "This instance" group (`components/instance-settings.tsx`) and a "Deployment settings" link in the setup page's "Setup is complete." notice; `route-tree.gen.ts` regenerated.
- Step 2: BuildBase's details in `components/buildbase-form.tsx` (setup's labels, hints and refused-field marking; a secret left empty keeps the saved one, shown only masked); the app addresses and webhook secret through setup's `OriginsStep` and `WebhookStep`; the billing mode with its loaded version (`components/billing-form.tsx`, `PUT /v1/settings/billing/instance`).
- Step 3: a "Test" button on each section and "Test all" with the count of passed, failed and not set up (`components/check-line.tsx`, `components/test-all.tsx`). `apps/api/src/platform/deployment/` (`checks.ts`, `result.ts`, `errors.ts`): `vault`, `buildbase` (setup's credential test on the saved secrets, `testSavedBuildBase`), `api_token` (the backfill's workspace list), `webhook_secret` (a delivery signed with the saved secret through `checkWebhookSignature`); in `apps/api/src/http/routes/deployment/checks.ts`: `app_origins`, `model_gateway`, `tracking` (`checkSaasConnection`, new in `features/tracking-domains/cloudflare/check.ts`) and `billing`. Each answers `pass`, `off` or `fail` with the error code and message; new codes `deployment.origin_unknown`, `deployment.origin_not_allowed`, `deployment.webhook_secret_missing`, `deployment.webhook_signature_failed`, `deployment.gateway_not_set`.
- Step 4: "Run provisioning backfill" (`components/provisioning.tsx`, `POST /v1/provisioning/backfill`) says how many workspaces were provisioned and skipped, or why it could not run.
- Step 5: `GET /v1/deployment` and `POST /v1/deployment/checks/{check}` (`instance_settings.read`), `PUT /v1/deployment/buildbase` (`instance_settings.update`, recent sign-in; `Setup.updateBuildBase` in `platform/setup/after-setup.ts`, new code `setup.secret_missing`, the isolate's service credential forgotten after a new org API token); registered in `src/http/routes/index.ts`; `apps/api/openapi.json` and `packages/client/src/generated/` regenerated; docs/permissions.md updated.
- Tests, Workers (`apps/api/src/http/routes/deployment/checks.test.ts`, 7, and `buildbase.test.ts`, 4): `T-087 answers every setup section to an instance admin, the secrets only masked`, `T-087 each section passes its own live check on a working instance, and none changes anything`, `T-087 a section not set up yet is off, with what to do`, `T-087 a failing check says why: BuildBase refusing the details or the token, an app address not allowed`, `T-087 the tracking check reads the zone with the saved Cloudflare token, and says when Cloudflare refuses it`, `T-087 the AI Gateway check passes once one is named`, `T-087 only an instance admin may run a check`, `AC-F009-4 T-087 an instance admin changes BuildBase's details after setup; secrets left out are kept`, `AC-F009-2 T-087 a replaced secret is tested with BuildBase before anything is saved`, `T-087 a secret left out with nothing saved is refused by name`, `CL-SEC-01 T-087 needs an instance admin with a recent sign-in`.
- Tests, unit (`apps/app/test/settings-deployment.test.tsx`, 8, and `settings-deployment-changes.test.tsx`, 3): `T-087 the settings page leads instance admins to the deployment screen`, `T-087 shows every setup section with the secrets only masked`, `T-087 each section's Test button runs its own check and says how it went`, `T-087 Test all runs every check and counts what passed, failed and is not set up`, `T-087 a test that cannot run says why, with the reference`, `T-087 the tracking and AI Gateway sections show what is saved and lead to their own screens`, `CL-SEC-01 T-087 a person who is not an instance admin is told so, and nothing is read`, `CL-UI-04 shows a problem when the sections cannot load`, `T-087 BuildBase's details are saved without the secrets left empty, and a refused field is named`, `T-087 the billing mode is saved with the version the screen loaded`, `T-087 the provisioning backfill says how many workspaces it provisioned, or why it could not run`.
- Browser (Chromium, `apps/app/e2e/deployment.e2e.ts`, 6 passed): `T-087 each section's Test button checks it live and says pass, fail or not set up`, `T-087 Test all runs every check; tracking passes once Cloudflare for SaaS is connected`, `T-087 BuildBase's details are changed keeping the saved secrets; a wrong token is refused by name`, `T-087 the app addresses, the webhook secret and the billing mode are changed and tested`, `T-087 the provisioning backfill runs and says what it did`, `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`.
- Step 6, screenshots (D-024; `apps/app/e2e/deployment-shots.ts`, added to `pnpm screenshots` before tracking domains), light and dark at 375 and 1280 px: docs/screenshots/deployment/ (`375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` as loaded; `tested-*` after "Test all" with each section's result). docs/screenshots/settings/ (page and profile) and docs/screenshots/setup/complete-* re-rendered with the new row and link; other re-renders were not kept. The full `pnpm screenshots` run stopped in the sending-domains screens (their "Add and check" button stayed disabled), after the settings and setup screens; the deployment screenshots were then taken alone with the same `shoot` steps.
- `TURBO_FORCE=true pnpm verify` green (budgets: API 1136 of 3072 KB, app initial JS 246 of 250 KB gzip: 245.5 to 245.7 KB, the screen and its words in their own chunk), including `packages/config/test/plan-tracking.test.js`. The first run failed on lint in `packages/testing/src/buildbase/auth-routes.ts` (a policy-like constant from the commit before this task's; fixed, CR-108 (1)), the second on a schema built before `@hono/zod-openapi` extended zod in one Workers test file (fixed in `routes/deployment/schemas.ts`).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers; the webhook check uses WEBHOOK_REPLAY_WINDOW_SECONDS). 04 pass (BuildBase, Cloudflare and settings answers parsed by the existing zod readers; the app through `@ce/client`). 05 pass (AppError codes; a check's failure is answered, never swallowed). 06 pass (each check logged by name, status and code; no secret). 07 pass (files under FILE_MAX_LINES: setup's service split into `secrets.ts` and `after-setup.ts`, tests split; kebab-case). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-108 (`openapi.test.ts`'s path list; `packages/testing` fix; en.json). 03 pass (one `register` line in `routes/index.ts`, one settings row, the route folder; route tree generated). 04 pass (BuildBase only through the facade and setup's credential test; Cloudflare through the tracking domains' client). 05 pass (instance-scoped reads only; changes through the settings service and the vault). 06 pass (no event added; changes audited by settings and vault). 07 n/a. 08 pass (three routes added, none changed or removed).
- CL-TEST: 01 pass (each step named by T-087 tests; AC-F009-2 and AC-F009-4 again for the change after setup). 02 pass (fake BuildBase, fake Cloudflare, fake keys and clock; no real service). 03 n/a. 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; the openapi path list only grows).
- CL-SEC: 01 pass: reads and checks need `instance_settings.read`, the BuildBase change `instance_settings.update` and a recent sign-in, the reused routes keep their guards; tested for members and stale sign-ins. 02 pass: no secret answered (only masked, checked in Workers, jsdom and browser tests), secret inputs are password fields without autocomplete, a secret left empty is kept, nothing logged but codes. 03 pass (the webhook check uses the webhook's own signature check). 04 n/a. 05 n/a. 06 pass (no new outside service).
- CL-UI: 01 pass (only @ce/ui components and tokens; `deployment.css`). 02 pass (one primary action, "Test all"). 03 pass: sentence case, buttons name their action, each failure says what happened and what to do. 04 pass: loading skeleton, not-admin notice, load problem, each test's pass, fail and not-set-up states, the backfill's result and failure. 05 pass (axe clean in jsdom and in both themes at 375 and 1280 px; every Test button named by its section). 06 pass (screenshots, no sideways scroll). 07 pass with CR-108 (2a): the screen's words in its own `messages.json`, the shared words in en.json. 08 pass (`@ce/client` hooks and its client only).
- Change requests: CR-107 (the plan change), CR-108 raised (non-blocking).

### T-088 Agent drafting over MCP

**Status:** done

Kind: fullstack. Size: M. Features: F-049, F-029, F-030. Depends on: T-035, T-036, T-061, T-063, T-087.

Lets a connected AI agent check the inbox and create a reply draft in a thread that has none, which then waits for a person's approval as every draft does, and tells people how to connect an agent (added at the owner's instruction on 2026-11-21, CR-110). No tool approves, undoes, discards or sends, and none is added.

Steps:

1. API: `POST /v1/threads/{id}/draft` creates a reply draft for a thread with no open draft (being written, needing input, needing approval, approved or sending), answering the thread's newest triaged message from the prospect. Either from a given `body` (the same checks a person's edited text gets: not empty, within DRAFT_BODY_MAX_CHARACTERS, no `{{`; it lands as Needs approval) or by asking the existing drafting pipeline to write one, following an optional `instruction` (the same context, code checks, single regeneration and hosted-mode credits as a rewrite; it lands as Needs approval or Needs your input). Permission `drafts.approve` with the mailbox rule of approval (a private mailbox's owner; in a shared one its owner, admins and reviewers), as editing a draft has; 404 for a thread the person may not see. 409 when an open draft exists (naming it), when no message from the prospect was triaged yet, when the newest one closed the thread (not interested, unsubscribe), or when the newest message already had a draft that was sent or discarded. Audited (`draft.requested`) and `draft.created` emitted as drafting does. `apps/api/openapi.json` and the generated client regenerated; docs/permissions.md updated.
2. MCP tools, each through the API's own routes as the granting person, each answer marked as data and never an instruction: `create_reply_draft` (write; body or instruction; never sends; its answer says the draft waits for a person's approval), `list_mailboxes` (read, `GET /v1/mailboxes`), `get_inbox_counts` (read, `GET /v1/threads/counts`), `list_review_queue` (read, `GET /v1/review`). The server's instructions name them. Tools tests updated: a draft created by an agent waits for approval and nothing is sent; an open draft is a conflict; the reads see what the person sees.
3. App: a "Connect an agent" card on Settings → Developers, its words and code loaded with that screen (the app's initial JS stays within its 250 KB budget), showing the MCP URL (`<API origin>/mcp`, copyable), what an agent can do (read the inbox, mailboxes, counts, review queue and drafts; write, rewrite and queue reply drafts) and cannot do (approve or send: a person approves in the app), and whether agent sign-in is ready, from a new `GET /v1/mcp/connection` (`resources.read`).
4. Deployment: an `mcp` check on Settings → Deployment that requests the API's own `/mcp/server-card` and `/.well-known/oauth-protected-resource/mcp` in-process and passes when both answer and the metadata names the endpoint and an authorization server; off before BuildBase is set up; shown as its own section with a Test button and counted by "Test all".
5. Docs: docs/self-hosting/buildbase.md's MCP section (the BuildBase console steps, the URL, what agents may do) and a short how-to, docs/self-hosting/connect-an-agent.md.
6. Screenshots (D-024): Settings → Developers with the card and Settings → Deployment with the new section, light and dark at 375 and 1280 px, to `docs/screenshots/developers/` and `docs/screenshots/deployment/`, listed in the evidence.

Creates: `apps/api/src/features/approval/start.ts`, `apps/api/src/features/approval/start.test.ts`, `apps/api/src/features/approval/http/start-route.ts`, `apps/api/src/features/drafting/request.ts`, `apps/api/src/mcp/tools/workspace.ts`, `apps/api/src/mcp/connection.ts`, `apps/api/src/mcp/connection.test.ts`, `apps/app/src/routes/settings/developers/components/connect-agent/**`, `apps/app/test/settings-developers-agent.test.tsx`, `docs/self-hosting/connect-an-agent.md`

May edit: `apps/api/src/features/approval/index.ts`, `apps/api/src/features/approval/errors.ts`, `apps/api/src/features/approval/http/**`, `apps/api/src/features/drafting/index.ts`, `apps/api/src/features/drafting/errors.ts`, `apps/api/src/mcp/**`, `apps/api/src/http/routes/index.ts` (the route registration), `apps/api/src/http/routes/deployment/**`, `apps/api/src/platform/deployment/**`, `apps/api/src/http/openapi.test.ts` (its path list), `apps/api/openapi.json`, `packages/client/src/generated/**`, `apps/app/src/routes/settings/developers/**`, `apps/app/src/routes/settings/deployment/**`, `apps/app/test/**`, `apps/app/e2e/developers.e2e.ts`, `apps/app/e2e/developers-shots.ts`, `apps/app/e2e/deployment.e2e.ts`, `apps/app/e2e/deployment-shots.ts`, `docs/permissions.md`, `docs/self-hosting/buildbase.md`, `docs/self-hosting/README.md`, `docs/screenshots/developers/**`, `docs/screenshots/deployment/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-21: built and tested against the fake BuildBase, fake models (the drafting fixtures' fake model server) and a fake clock (Workers tests), the fake API (jsdom) and the browser checks' stack (the real API Worker under `wrangler dev`, the fake BuildBase). Fake values only; no real BuildBase, model or mail host called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed; no variable, secret, event, migration, constant or dependency added. Files outside the lists and judgment calls: CR-110.
- Step 1: `POST /v1/threads/{id}/draft` (`features/approval/http/start-route.ts`, registered under `/v1/threads` in `src/http/routes/index.ts`), `drafts.approve` plus approval's mailbox rule (`authorizeApproval`); `features/approval/start.ts` finds the thread's newest received message from the prospect and its triage label, refuses with 409 `approval.draft_open` (naming the draft; open = drafting, needs input, needs approval, approved, sending), `approval.nothing_to_answer`, `approval.thread_closed` (not interested, unsubscribe, bounce) and `approval.already_answered`; a `body` passes the edit's checks (`checkedBody`) and lands as Needs approval (a person-written version); otherwise `draftOnRequest` (`features/drafting/request.ts`, exported charged like a rewrite from `drafting/index.ts`) builds the context, generates with the same checks and single regeneration, following `instruction`. Both write an audit row `draft.requested` and emit `draft.created` (cause `rewrite`) in the same commit. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated (`startThreadDraft`, `getAgentConnection`); docs/permissions.md updated.
- Step 2: `create_reply_draft` (write, in `mcp/tools/drafts.ts`; answers `autonomy: assisted, waitsForApproval: true`), `list_mailboxes`, `get_inbox_counts` and `list_review_queue` (read, `mcp/tools/workspace.ts`), all through `defineOutreachTool` (the data-not-instructions note on every answer; the plan gate on writes); registered in `mcp/tools/index.ts`; the server's instructions name them (`mcp/stack.ts`).
- Step 3: `GET /v1/mcp/connection` (`resources.read`, `mcp/connection.ts`) answers the MCP URL and whether the endpoint's documents answer; the lazily loaded card `routes/settings/developers/components/connect-agent/` (its own chunk via `React.lazy`, its words in `messages.json`) shows the URL with "Copy URL", "Agent sign-in is ready" or not (with why), and what an agent can and cannot do.
- Step 4: the `mcp` deployment check (`checkAgentEndpoint`, added to `DEPLOYMENT_CHECKS` and the checks route) requests `/mcp/server-card` and `/.well-known/oauth-protected-resource/mcp` in-process; pass names the endpoint and BuildBase's authorization server; `setup.required` is off. Settings → Deployment shows "AI agents (MCP)" with the URL and its Test button; "Test all" counts it.
- Step 5: docs/self-hosting/buildbase.md section 4 (console steps, the deployment test, what agents may do, CORS note), docs/self-hosting/connect-an-agent.md (linked from the self-hosting README and published on the site).
- Tests, Workers: `apps/api/src/features/approval/start.test.ts` (6): `T-088 a person's text becomes the thread's draft, waiting for approval; nothing is sent`, `T-088 without a text, the drafting pipeline writes it; with no model it needs input`, `T-088 refuses a thread with an open draft, naming it`, `T-088 refuses an unlabelled, closing or already answered message`, `T-088 checks the text as an edit is checked, and takes a text or an instruction, not both`, `CL-SEC-01 T-088 needs what editing a draft needs: a private mailbox's owner, or in a shared one its owner, admins and reviewers`; `apps/api/src/features/drafting/request.test.ts` (1): `AC-F029-2 T-088 writes a draft where triage wrote none, following the instruction, with the same checks`; `apps/api/src/mcp/tools.test.ts` (+2): `AC-F049-3 T-088 create_reply_draft creates the thread's draft, waiting for a person's approval; nothing is sent`, `AC-F049-2 T-088 reads the mailboxes, the inbox's counts and the review queue as the person sees them`; `apps/api/src/mcp/connection.test.ts` (3): `T-088 tells a person the MCP URL and that agent sign-in is ready`, `CL-SEC-01 T-088 needs a signed-in person who may see the workspace's resources`, `T-088 passes when the endpoint answers and its metadata names it and BuildBase, changing nothing`. The existing `AC-F049-3 no tool approves, undoes, discards or sends` still passes with the new tools.
- Tests, unit (jsdom): `apps/app/test/settings-developers-agent.test.tsx` (4): `T-088 shows the MCP URL to copy and that agent sign-in is ready`, `T-088 says an agent drafts but never approves or sends: a person approves every reply`, `T-088 says when agent sign-in is not ready, and why`, `CL-UI-04 T-088 shows a problem when the check cannot be read`; `settings-deployment.test.tsx` now also expects the "AI agents (MCP)" section and its check in "Test all".
- Browser (Chromium): `apps/app/e2e/developers.e2e.ts` and `deployment.e2e.ts`, 10 passed, including `T-088 Connect an agent shows the MCP URL, that agent sign-in is ready, and that agents never send`, the `mcp` section's live test, and "Test all" (`Passed: 8. Failed: 0. Not set up: 1.`); the axe and sideways-scroll checks of both screens pass with the new card and section.
- Step 6, screenshots (D-024), light and dark at 375 and 1280 px: docs/screenshots/developers/ (`375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png`, `empty-*`, now with the card) and docs/screenshots/deployment/ (`375-*`, `1280-*`, `tested-*`, now with the AI agents section), taken with `pnpm screenshots`' own `shootDeployment` and `shootDevelopers` steps alone (a temporary driver, not kept); no other screen re-rendered.
- `TURBO_FORCE=true pnpm verify` green in a clean worktree holding only this task's files (budgets: API 1141 of 3072 KB, app initial JS 246 of 250 KB gzip, the card and its words in their own chunk), including `packages/config/test/plan-tracking.test.js`. The first run, in the shared working tree, failed on lint in `apps/app/test/fixtures/sdk.ts`, part of another person's uncommitted work there (CR-110 (3)); a pre-existing lint error in `routes/auth/guards.ts` was fixed (CR-110 (1)).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers: DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS, BILLING_DRAFT_CREDITS). 04 pass (requests parsed by zod; the endpoint's documents parsed before use). 05 pass (AppError codes for every refusal; a failed check is answered, never swallowed). 06 pass (`approval.requested`, `drafting.requested`, `mcp connection not ready` logged with codes only, no text). 07 pass (files under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass (lint boundaries; BuildBase only through the facade). 02 pass with CR-110 (files outside the lists named there). 03 pass (one `register` line each for `/v1/threads` and `/v1/mcp`, tools in the MCP registry, one deployment check, one settings card). 04 pass (models through the model runner, charged through billing). 05 pass (workspace-scoped repository only; tools never read D1). 06 pass (no event added; `draft.created` v1 as drafting emits it). 07 n/a. 08 pass (two routes added, none changed or removed).
- CL-TEST: 01 pass (each step named by T-088 tests; AC-F029-2, AC-F049-2, AC-F049-3 again). 02 pass (fake BuildBase, fake model server, fake clock; no real service). 03 n/a. 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; the openapi path list and the deployment check counts only grow).
- CL-SEC: 01 pass: the route needs `drafts.approve` and the mailbox rule (404 for a mailbox one may not know, 403 for one one may not approve in), tested per role; the connection route needs `resources.read`; the check needs an instance admin. 02 pass: no secret answered or logged; the agent's text is checked and stored only in `draft_versions`, never in events or logs. 03 pass: no tool approves, undoes, discards or sends (tested); every draft waits for a person. 04 pass: tool answers carry the data-not-instructions note; the instruction goes through the same code checks as a rewrite. 05 pass (private mailbox content only for its owner, tested). 06 pass (no new outside service).
- CL-UI: 01 pass (only @ce/ui components and tokens; `connect-agent.css`). 02 pass (no new primary action; "Copy URL" is secondary). 03 pass: sentence case; what an agent cannot do is said plainly; not-ready says why and what to do. 04 pass: loading skeleton, ready, not ready, load problem. 05 pass (axe clean in jsdom and in both themes at 375 and 1280 px). 06 pass (screenshots, no sideways scroll). 07 pass with CR-110: the card's words in its own `messages.json`, the deployment section's in the deployment screen's. 08 pass (`@ce/client` hooks only).
- Change requests: CR-110 (the plan change, the assessment, and this task's files outside the lists and judgment calls).

### T-089 Full MCP coverage

**Status:** done

Kind: backend. Size: L. Features: F-049. Depends on: T-088.

Lets a connected AI agent do almost everything a person does in the app over MCP, so people have an easy way to connect an agent and run their outreach from it (added at the owner's instruction on 2026-11-21, CR-112). Every tool still calls the API's own routes in-process as the granting person (permissions, mailbox visibility, plan gates and the audit log are the app's), every answer carries the data-not-instructions note, and every write tool's answer carries `app_url`, the app screen it concerns. The owner's decisions: an agent never receives a mailbox password (SMTP and IMAP are a link to the app's form); nothing an agent does starts real email (launching or resuming a campaign, approving reviewed contacts and angles, and approving reply drafts stay a person's click in the app, and the agent gets a link to that screen); admin and instance things stay in the app only.

Steps:

1. Workspace: when `workspaceId` is left out, a tool uses the connection's pinned workspace, else the person's only BuildBase workspace (read with their own session, as `list_workspaces` does); with two or more it refuses naming each (name and id), with none it says they have no workspace yet and points to the app. Given ids are used as before (membership still checked by the routes).
2. Links: the app's origin is the first saved or configured app origin, else the API's address with `api` swapped for `app` (as the App Worker finds its API); `app_url` is `<app origin><path>` (the path alone when no origin is known).
3. Mailboxes: `get_mailbox_connect_options` (read), `start_mailbox_connection` (write: Google or Microsoft through a provider app; answers the provider's sign-in page for the person to open; the callback finishes in their browser as today), `get_smtp_connect_link` (link only: `<app>/mailboxes/connect`; no tool takes a password), `get_mailbox_health` (read).
4. Sending domains: `list_sending_domains` (read, with records and status), `add_sending_domain` and `check_sending_domain` (write; DNS checks only, no email).
5. Offers, personas, sequences: `list_offers`, `get_offer`, `create_offer`, `update_offer`, `draft_offer_from_url` (model credits in hosted mode; saves nothing); `list_personas`, `get_persona`, `create_persona`, `update_persona`, `get_persona_builder`, `message_persona_builder` (credits), `list_persona_templates`, `start_persona_from_template`; `list_sequences`, `get_sequence`, `create_sequence`, `update_sequence`, `list_sequence_templates`, `start_sequence_from_template`.
6. Companies: `list_companies`, `get_company`, `list_imports`, `preview_import`, `import_companies` (CSV text or a domain list), `list_discovery_providers`, `search_discovery` (spends the provider's credits on the workspace's own key; saves nothing).
7. Campaigns and results: `list_campaigns`, `get_campaign`, `create_campaign` (a draft), `update_campaign`, `pause_campaign` (stops sending), `archive_campaign` (destructive: stops its enrolments and releases its companies), `get_results`; `get_handoff_link` (link only) answers the screen where a person launches or resumes a campaign, approves reviewed contacts, or approves a reply. No tool launches, resumes, approves, enrols or sends; the reply draft tools' answers gain `app_url` to the thread.
8. Tests: each tool through the MCP endpoint against the fakes; no tool's input has a password field; no tool launches, resumes or approves; every write answer has `app_url`; the plan gate applies to the new write tools; the workspace is chosen for one, refused naming them for many, refused for none, and a given one is used.
9. Docs: docs/self-hosting/connect-an-agent.md lists every tool (read, write, link only) and what needs a person; the "Connect an agent" card's lazily loaded words say what an agent can do now.

Creates: `apps/api/src/mcp/tools/mailboxes.ts`, `apps/api/src/mcp/tools/domains.ts`, `apps/api/src/mcp/tools/offers.ts`, `apps/api/src/mcp/tools/personas.ts`, `apps/api/src/mcp/tools/sequences.ts`, `apps/api/src/mcp/tools/companies.ts`, `apps/api/src/mcp/tools/campaigns.ts`, `apps/api/src/mcp/tools/handoff.ts`, `apps/api/src/mcp/tools/links.ts`, `apps/api/src/mcp/tools/workspace-choice.ts`, `apps/api/src/mcp/tools/*.test.ts`, `apps/api/src/mcp/fixtures/**`

May edit: `apps/api/src/mcp/**`, `apps/app/src/routes/settings/developers/components/connect-agent/**`, `apps/app/test/settings-developers-agent.test.tsx`, `apps/app/e2e/developers.e2e.ts`, `docs/self-hosting/connect-an-agent.md`, `docs/self-hosting/buildbase.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-21: built and tested against the fake BuildBase (agent sign-in, workspaces, plans), the fake DNS resolver and local D1 and KV. Fake values only; no real BuildBase, model, mail host, DNS or discovery provider called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed; no route, variable, secret, event, migration, constant or dependency added. Files outside the lists (none) and judgment calls: CR-112.
- Step 1: `mcp/tools/workspace-choice.ts` (`chosenWorkspace`), called once in `defineOutreachTool` (`mcp/tools/define.ts`): the given id, else the pinned one, else the person's only workspace from `ctx.bb.workspace.list()` (their own session); two or more refuse `bad_request` with `details.code` `auth.workspace_required` and `details.workspaces` (name and id each, also in the message); none refuses `not_found` `auth.no_workspace` pointing to the app. The `workspaceId` field says it is optional with one workspace.
- Step 2: `mcp/tools/links.ts` (`appOriginOf`, `siblingAppOrigin`, `APP_PATHS`, `linked`); `OutreachContext.appOrigin` set in `mcp/stack.ts`; `WorkspaceApi` gains `appOrigin`, `appUrl` and PATCH and extra headers (`mcp/workspace-api.ts`).
- Steps 3 to 7: `mcp/tools/mailboxes.ts`, `domains.ts` (named `list_domains`, `add_domain`, `check_domain`), `offers.ts`, `personas.ts`, `sequences.ts`, `companies.ts`, `campaigns.ts`, `handoff.ts`, registered in `mcp/tools/index.ts`; inputs reuse the routes' own request schemas; `start_mailbox_connection` dispatches `POST /v1/mailboxes/oauth/start` with the app's origin as `Origin`; `archive_campaign` is the one tool annotated destructive; a new `link` access (read-only annotations, no plan gate) for `get_smtp_connect_link` and `get_handoff_link`; the reply draft tools' answers gain `app_url` to the thread. The server's instructions name the new areas (`mcp/stack.ts`).
- Tests, Workers: `src/mcp/tools/workspace-choice.test.ts` (4): `T-089 one workspace: a tool without workspaceId acts in it`, `T-089 two or more: a tool without workspaceId refuses, naming each with its id`, `T-089 none: a tool without workspaceId says the person has no workspace yet`, `T-089 a given workspaceId is used, and one the person does not belong to is refused`; `src/mcp/tools/setup-tools.test.ts` (6): `T-089 start_mailbox_connection answers the provider's sign-in page for the person to open, returning to the app`, `CL-SEC-01 T-089 start_mailbox_connection needs mailboxes.connect and a provider app the workspace may use`, `T-089 get_smtp_connect_link answers the app's form; it takes no password and changes nothing`, `T-089 get_mailbox_health reads every mailbox's health the person may see`, `T-089 add_domain adds a domain and checks it with DNS lookups; check_domain checks again`, `CL-SEC-01 T-089 adding a domain needs settings.update, as in the app`; `src/mcp/tools/outreach-tools.test.ts` (5): `T-089 creates, reads and saves new versions, each change linking to its screen`, `T-089 the tools' input is checked as the routes check it`, `T-089 previews then imports a domain list, linking to the companies`, `T-089 creates a draft campaign and changes it; it stays a draft until a person launches it in the app`, `T-089 get_handoff_link points at the review queue and at a thread's reply`; `src/mcp/tools/coverage.test.ts` (5): `T-089 no tool takes a password, secret, token or key`, `T-089 no tool launches, resumes, approves, enrols or sends; link-only tools say where a person does it`, `T-089 the write tools are exactly the listed ones, each saying it sends no email or waits for a person`, `AC-F050-3 T-089 a plan without agent writes refuses the new write tools and keeps reads and links`, `T-089 the app's origin is the first app origin, else the API's with api swapped for app`. `tools.test.ts`: a call without `workspaceId` now succeeds for a one-workspace person, and `queue_reply_for_approval` answers the thread's `app_url`; `mcp.test.ts`: `archive_campaign` is the only destructive outreach tool. The existing `AC-F049-3 no tool approves, undoes, discards or sends` passes unchanged.
- Step 9: docs/self-hosting/connect-an-agent.md (read, write and link-only tables, "What needs a person", workspace choice), docs/self-hosting/buildbase.md section 4; the card's lazily loaded `messages.json` gains `can.setup`, `can.run`, `cannot.launch`, `cannot.password`, `cannot.admin`; `apps/app/test/settings-developers-agent.test.tsx` (+1): `T-089 says an agent sets up and runs outreach, but never starts email, takes a mailbox password or changes admin settings`; `apps/app/e2e/developers.e2e.ts` checks the new line (Chromium, 4 passed).
- `TURBO_FORCE=true pnpm verify` green (unit: ui 55, config 262, core 99, client 26, site 19, db 39, adapters 237, testing 109, app 228; Workers: api 1263, db 11, testing 3; budgets API 1152 of 3072 KB, app initial JS 246 of 250 KB gzip, the card's words in their own chunk).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass (no policy numbers: the routes' own schemas and PERSONA_AGENT_MESSAGE_MAX_CHARACTERS, RESULTS_PERIOD_DAYS_MAX). 04 pass (inputs parsed by zod before any call). 05 pass (refusals as tool errors with codes). 06 pass (nothing new logged). 07 pass (files under FILE_MAX_LINES). 08 pass. 09 pass (no dependency).
- CL-ARCH: 01 pass. 02 pass (only listed files). 03 pass (tools in the MCP registry only). 04 n/a. 05 pass (tools never read D1; every call goes through the API's routes). 06 pass (no event). 07 n/a. 08 pass (no route added or changed).
- CL-TEST: 01 pass (each step named by T-089 tests; AC-F050-3 again). 02 pass (fake BuildBase, fake DNS; no real service). 03 n/a. 04 pass. 05 pass (nothing skipped; two assertions follow the owner's decisions, CR-112).
- CL-SEC: 01 pass: each tool needs the route's own permission and mailbox rule (tested for mailboxes.connect, settings.update and other workspaces). 02 pass: no tool takes or answers a password, secret or token (tested over every input schema); the OAuth answer carries no secret. 03 pass: no tool approves, launches, resumes, enrols or sends (tested); campaigns made by agents stay drafts. 04 pass: every answer carries the data-not-instructions note. 05 pass. 06 pass (no new outside service).
### T-056 Microsoft 365 adapter

**Status:** done

Kind: adapter. Size: M. Features: F-044. Depends on: T-055. Completes: F-044.

Fake Graph server, Graph adapter with subscriptions, lifecycle handling and delta sync.

Steps:

1. Fake Graph in @ce/testing.
2. Adapter and webhook routes with validation and clientState checks.
3. Renewal cron; pass the contract suite.
4. Register Microsoft's OAuth connector and token refresher (`oauthConnectors.define("microsoft", ...)`, `tokenRefreshers.define("microsoft", ...)`) from `apps/api/src/http/routes/index.ts`, as Google's are (CR-040, CR-041, CR-043).

Creates: `packages/adapters/src/mail/graph/**`, `packages/testing/src/fakes/graph/**`, `apps/api/src/http/routes/webhooks/graph/**`

May edit: `packages/adapters/src/registry.ts`, `packages/testing/src/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/cron/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-19: built and tested against the fake Microsoft 365 from @ce/testing (Graph's mail and subscription endpoints and the identity platform, on Microsoft's real hosts in-process), local D1 and KV, a fake clock and a random MASTER_KEY; no Microsoft host is called, no real credential exists or was used, and no mail is sent. No Cloudflare resource, no environment variable or secret (the webhook address is API_BASE_URL when set, else remembered from the OAuth callback), no new BuildBase call (CR-009 not involved), no runtime dependency. One constant added: `GRAPH_SUBSCRIPTION_LIFETIME_HOURS` (70 hours) in CONSTANTS.md and the constants module. Files outside the lists and judgment calls are in CR-085.
- Step 1 (fake Graph): `packages/testing/src/fakes/graph/` (`createFakeGraph`, exported from `packages/testing/src/index.ts`): accounts with an inbox and Sent Items, conversations threaded by In-Reply-To and References, `/me`, messages by `internetMessageId eq` and `conversationId eq` filters, `/messages/{id}/$value`, `sendMail` and the `reply` action with a base64 MIME body (each recorded with how it was sent), delta rounds per folder (`receivedDateTime ge` filter, `Prefer: odata.maxpagesize`, next and delta links, 410 once `expireDelta` runs), subscriptions (create validates the notification and lifecycle URLs by POSTing a `validationToken` to a webhook, Outlook's 4230-minute limit, PATCH renew, reauthorize, delete), builders for change and lifecycle notifications (with a forged clientState on demand), the v2.0 consent and token endpoints (PKCE, refresh-token rotation), scripted failures, and a request log with `secure`; every other host is refused.
- Step 2 (adapter and webhook): `packages/adapters/src/mail/graph/`: `manifest.ts` (id `graph`, provider `microsoft`, scopes Mail.Read, Mail.Send, User.Read, offline_access, openid, email, profile; cold, replies, notices), `adapter.ts` (`createGraphAdapter`), `api.ts` (Graph only, https only; 401/403 `mail.unauthorized`, 429 `mail.rate_limited`, 5xx and network `mail.unavailable`, other 4xx `mail.rejected`, 404 null, 410 `gone` for delta; every answer parsed with zod in `schemas.ts`), `send.ts` (our MIME through `sendMail`; a reply through `POST /me/messages/{id}/reply` on the message it answers, found by Message-ID, AC-F044-1), `delta.ts` and `cursor.ts` (the position is each folder's filtered first round run to its delta link, so no history is read; reads follow the links at most `limit` at a time; links off Graph make the cursor expired), `resync.ts` (conversations by id or Message-ID), `subscriptions.ts`, `notifications.ts` (validation token, notification parsing, clientState made and kept as SHA-256 and compared in constant time, `lifecycleRecovery`), `sync-plan.ts` (`graphSyncPlan`), `oauth/microsoft.ts` (consent with PKCE in `common` or the app's tenant, code exchange reading `/me`, refresh with rotation, `revoke` answering `not_supported`), `errors.ts` (`graph.notification_unverified`). One line in `packages/adapters/src/registry.ts` installs it. `apps/api/src/http/routes/webhooks/graph/`: `POST /v1/webhooks/graph/{notifications|lifecycle}` (public; registered with one line) answers a `validationToken` as plain text, otherwise trusts a notification only with a subscription we keep and its clientState (else 401, logged without the secret), wakes the sync with `mail.notification_received` (`provider: microsoft`) for a change or `missed`, marks the subscription for reauthorization after `reauthorizationRequired` and for a new one after `subscriptionRemoved` (which also wakes the sync); `store.ts` keeps the records in KV. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Step 3 (renewal cron, contract): `keeper.ts` and `job.ts`, the job `graph_subscriptions` of the every-minute Cron Trigger (`apps/api/src/cron/index.ts`): every CATCHUP_SYNC_MINUTES it finds the connected Microsoft mailboxes (`discover.ts`), then subscribes, renews every GRAPH_SUBSCRIPTION_RENEW_HOURS (asking GRAPH_SUBSCRIPTION_LIFETIME_HOURS), reauthorizes, makes again or removes, as each mailbox's record says, with the token from the mailbox's coordinator; what cannot run now is retried after CATCHUP_SYNC_MINUTES. The adapter passes all 14 checks of the shared contract suite against the fake Graph (AC-F044-4).
- Step 4: `apps/api/src/http/routes/index.ts` defines Microsoft's connector (`oauthConnectors.define("microsoft", ...)`) and refresher (`tokenRefreshers.define("microsoft", ...)`) from `microsoftOAuth` over Workers' fetch, registers the webhook route, and puts the middleware that remembers the API's address on the OAuth callback path.
- Tests, @ce/adapters (31 new): `contract.test.ts`: `AC-F044-4 verify: …` through `AC-F044-4 encrypted: …` (14); `adapter.test.ts`: `AC-F044-1 replies with Graph's reply action on the message answered, in its conversation`, `AC-F044-1 a reply to a message the mailbox no longer holds goes out with sendMail`, `AC-F044-4 reads only what arrived after its position, and keeps its place inside a page`, `AC-F044-4 a cursor it did not issue, or one pointing off Graph, is expired, so no token leaves`, `AC-F044-2 subscribes to the inbox, renews, reauthorizes and removes the subscription`, `T-056 maps Graph's failures onto the mail errors, naming no token`, `T-056 is installed in the API's adapter registry as the Microsoft mailbox adapter`; `notifications.test.ts`: `AC-F044-3 reads the validation token of a validation request, and nothing else`, `AC-F044-3 trusts a notification only when its clientState hashes to the one kept`, `AC-F044-2 reads lifecycle events and leaves out ones it does not know`, `AC-F044-2 reauthorizationRequired reauthorizes; subscriptionRemoved recreates and reads; missed reads`; `sync-plan.test.ts`: `AC-F044-2 renews the subscription every GRAPH_SUBSCRIPTION_RENEW_HOURS, before it ends, and still catches up`; `oauth/microsoft.test.ts`: `AC-F018-1 asks for the Graph mail scopes and offline access with PKCE S256, in the app's tenant`, `AC-F018-1 exchanges the code with the verifier and reads the account's address and name`, `T-056 refreshes with the issuing app and keeps Microsoft's rotated refresh token`, `T-056 a 429, a 5xx or an unreachable Microsoft is transient; an unreadable answer is not trusted`; `registry.test.ts`'s installed list gains `graph`. @ce/testing (5): `graph.test.ts`: `AC-F044-1 a reply action keeps the replied message's conversation; sendMail starts one`, `AC-F044-4 reads a folder's changes in delta rounds, in pages, and expires its tokens`, `AC-F044-3 validates a subscription's URLs by echoing the token, and carries its clientState`, `AC-F044-2 renews and reauthorizes a subscription within Outlook's longest lifetime`, `T-056 signs in with PKCE, refreshes with rotation, and fails scripted calls and other hosts`.
- Integration, Workers (`apps/api/src/http/routes/webhooks/graph/`, harness `fixtures/graph-api.ts` over T-023's mailboxes harness; the fake Graph validates the URLs through the real route): `keeper.test.ts`: `AC-F044-2 subscribes a connected Microsoft mailbox, its URLs validated by the webhook, keeping only the clientState's hash`, `AC-F044-2 renews the subscription every GRAPH_SUBSCRIPTION_RENEW_HOURS, not before`, `AC-F044-2 reauthorizationRequired is reauthorized and renewed; subscriptionRemoved is made again`, `AC-F044-2 a subscription Graph no longer knows is made again at renewal`, `T-056 drops the subscription of a mailbox that may no longer sync`, `T-056 waits, logging why, while the API's address or the mailbox's token is unknown`; `notifications.test.ts`: `AC-F044-3 answers Graph's validation token as plain text on both URLs, doing nothing else`, `AC-F044-3 a change notification with its subscription's clientState wakes the mailbox's sync`, `AC-F044-3 CL-SEC-03 refuses a wrong or missing clientState and an unknown subscription, waking nothing, and logs it`, `AC-F044-2 a missed lifecycle event wakes the sync; a removed mailbox's notification is ignored`, `T-056 remembers the API's https address from the OAuth callback, for the keeper`. F-044 is completed: AC-F044-1 to AC-F044-4 each have tests by id; FEATURES.md ticks are left to a person.
- Browser: `apps/app/e2e/mailbox-connect.e2e.ts`'s first check now expects Microsoft, like Google, to wait only for a provider app (CR-085): 3 passed. Screenshots (`pnpm screenshots`, D-024): no screen's code changed, but Connect a mailbox now offers Microsoft, so `docs/screenshots/mailbox-connect/375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png` are re-rendered ("Connect with Microsoft" enabled for the demo's Microsoft app); the other re-renders differed only in rendering and were not kept.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 95, app 189, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1024, db 11, testing 3; budgets API 965 of 3072 KB, app initial JS 242 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: GRAPH_SUBSCRIPTION_RENEW_HOURS, GRAPH_SUBSCRIPTION_LIFETIME_HOURS (new), CATCHUP_SYNC_MINUTES and MAILBOXES_MAX from `@ce/core/constants`; HTTP statuses, unit conversions and the clientState's byte count are named; the fake's Microsoft lifetimes live in `fakes/graph/fixtures/microsoft.ts`. 04 pass: every Graph, token and `/me` answer parsed with zod; the OutgoingMail parsed before sending; notification bodies parsed (`validation.invalid_input`); cursors and KV records parsed. 05 pass: AppError codes `mail.*`, `graph.notification_unverified`, `validation.invalid_input`. 06 pass: core logger only; ids, codes, counts and reasons logged, never a token, address or clientState (tested). 07 pass (largest file 222 lines, `fakes/graph/graph.test.ts`; kebab-case). 08 pass. 09 pass: no dependency added; WebCrypto hashes the clientState.
- CL-ARCH: 01 pass (lint boundaries; apps/api imports `@ce/adapters/mail/graph`). 02 pass with CR-085. 03 pass: one `registerAdapter` line, one `register` line, one Cron job entry, Microsoft's connector and refresher defined into T-023's and T-022's registries. 04 pass: every Microsoft call (Graph, token, `/me`) is in `packages/adapters`; the API passes Workers' fetch in. 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: the wake-up is an event committed through the unit of work. 07 pass: no timers; the Cron Trigger runs the keeper, the notification only emits. 08 pass: only a new endpoint, a new Cron job, a new constant and new exports; `mail.notification_received` v1 reused unchanged.
- CL-TEST: 01 pass (AC-F044-1 to AC-F044-4 named by tests). 02 pass: fake Microsoft from @ce/testing, fake clock, no real provider; the fake refuses other hosts and every request was https (asserted). 03 pass: the Microsoft 365 adapter passes the shared contract suite. 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; exact lists in the registry, OpenAPI, cron and e2e tests gained the new adapter, path and job, CR-085).
- CL-SEC: 01 pass (the webhook route is `public` and authenticated by clientState; no other route added). 02 pass: tokens only from the coordinator's `accessToken()` and the vault; client secrets from the vault; the clientState only as a SHA-256; none in errors, logs, events or KV values (tested). 03 pass: notifications without a subscription of ours and its clientState are refused with 401 and logged, waking nothing; the validation token is echoed only as `text/plain`; constant-time comparison. 04 pass: fetched mail is returned as raw bytes, never interpreted; a notification's content is not trusted (the sync reads from its stored position). 05 pass: nothing is stored from mail here. 06 pass: only Microsoft's hosts (an allowed mail provider) over https; a cursor cannot point a token elsewhere (tested).
- Change requests: CR-085 raised (non-blocking).

### T-057 Tracking domains

**Status:** done

Kind: fullstack. Size: M. Features: F-045. Depends on: T-055.

Cloudflare for SaaS custom hostnames, host routing in the Worker, status screen and daily checks.

Steps:

1. Cloudflare API client with a fake.
2. Host router for tracking paths.
3. Settings screen.

Creates: `apps/api/src/features/tracking-domains/**`, `packages/db/src/schema/tracking-domains.ts`, `apps/app/src/routes/settings/tracking-domains/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/cron/index.ts`, `apps/api/src/platform/settings/registry.ts`, `apps/api/src/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-19: built and tested against a fake Cloudflare for SaaS API (in-process in the Workers tests; a local server in the browser checks and screenshots, set as the instance's API address), local D1 and KV, a fake clock and a random MASTER_KEY; no Cloudflare API is called, no Cloudflare resource, custom hostname, DNS record or zone was created or changed, CLF_ADMIN_TOKEN was not used, and no mail is sent. No environment variable or secret (the zone and token are entered by the instance admin on the screen, D-024), no runtime dependency, no new event. Constants added: `TRACKING_DOMAINS_MAX` (5), `TRACKING_DOMAIN_RECHECK_HOURS` (24), `TRACKING_DOMAIN_PENDING_CHECK_MINUTES` (5), `TRACKING_DOMAIN_CHECKS_PER_SWEEP` (10). Files outside the lists, judgment calls and follow-ups: CR-086.
- Step 1 (Cloudflare API client with a fake): `apps/api/src/features/tracking-domains/cloudflare/client.ts` (`cloudflareSaas`: read the zone, its fallback origin, create, read and delete a custom hostname with `ssl: { method: "http", type: "dv" }`; every answer parsed with zod; 401/403 or `success: false` `tracking_domain.cloudflare_refused`, 5xx, timeout or unreadable `tracking_domain.cloudflare_unavailable`, 404 on a read is none), `cloudflare/setup.ts` (the instance's connection: the zone and fallback origin read before saving; the token in the instance vault as `tracking_domains.cloudflare_token`, shown only masked; zone id, zone name, CNAME target and API address in the new instance section `tracking_domains`, whose `apiUrl` may only be Cloudflare's API or localhost), `fixtures/fake-cloudflare.ts`. Data: `packages/db/src/schema/tracking-domains.ts` (`tracking_domains` per workspace; `tracking_hostnames`, instance-scoped, hostname to domain, workspace, website and next check), migration `0026_tracking_domains.sql`. Routes (`/v1/tracking-domains`, registered with one line): `GET /` (`settings.read`), `POST /`, `PATCH /{id}`, `POST /{id}/check`, `DELETE /{id}` (`settings.update`), `GET /setup` (`instance_settings.read`), `PUT` and `DELETE /setup` (`instance_settings.update`, recent sign-in). Adding creates the custom hostname, then writes the rows and audit in one batch (the hostname is deleted again if the rows cannot be written); Pending until Cloudflare reports the hostname active with a live certificate, then Active; Paused when a later check finds the CNAME moved or gone, the certificate failed, or the hostname removed or blocked. `trackingHostFor(db, workspaceId)` answers the active hostname new emails use, or null (AC-F045-3). The `tracking_domains` job of the every-minute Cron Trigger checks pending domains every TRACKING_DOMAIN_PENDING_CHECK_MINUTES and the others every TRACKING_DOMAIN_RECHECK_HOURS, at most TRACKING_DOMAIN_CHECKS_PER_SWEEP a run. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Step 2 (host router): `router.ts`, run first by the Worker's `fetch` (`apps/api/src/index.ts`): localhost, workers.dev, the API_BASE_URL host and the SaaS zone with its subdomains go to the API; a tracking hostname serves `/robots.txt` (`User-agent: *` / `Disallow: /`), `/` (302 to the domain's website, `x-robots-tag: noindex, nofollow`) and the paths features register with `trackingHostRoutes.define` (T-058, T-060); everything else on it is 404; any other host is refused with 421 (AC-F045-2). Before Cloudflare for SaaS is set up every host reaches the API, as before.
- Step 3 (settings screen): `/settings/tracking-domains` (`apps/app/src/routes/settings/tracking-domains/`, lazy-loaded by file routing): add a hostname and website, the domains table with Pending / Active / Paused and Check now / Remove, "Records to add" with the CNAME (host and target, copy) and what to do for each problem, a notice when the instance is not set up, and for instance admins "Cloudflare for SaaS (this instance)" (zone id, API token, optional CNAME target; then connected with the token masked, and Disconnect). The settings page gains a "Tracking" group with a row to it.
- Tests, Workers (`apps/api/src/features/tracking-domains/`, 23): `tracking-domains.test.ts`: `AC-F045-1 adding a tracking domain creates a custom hostname and shows the CNAME to add, then Pending and Active`, `AC-F045-1 the instance admin connects the zone; the token is tested, kept in the vault and shown only masked`, `AC-F045-1 the CNAME target is the zone's fallback origin, or the one the admin names`, `AC-F045-1 before the instance is set up, the screen says so and nothing can be added`, `T-057 refuses a hostname that is not one, one on the instance's zone, one already added, and more than TRACKING_DOMAINS_MAX`, `T-057 the website defaults to the hostname's parent domain and can be changed`, `T-057 removing deletes the custom hostname and the rows; a Cloudflare refusal on add leaves nothing`; `router.test.ts` (through the Worker's own `fetch`): `AC-F045-2 the root path of a tracking domain redirects to the company website`, `AC-F045-2 robots.txt on a tracking domain disallows crawling`, `AC-F045-2 unknown hosts are refused; the API is not served on a tracking domain`, `AC-F045-2 the instance's own hosts reach the API: its zone, API_BASE_URL, workers.dev and this machine`, `AC-F045-2 before Cloudflare for SaaS is set up, every host reaches the API`, `T-057 tracking hosts serve the paths features register, with the domain they belong to`; `recheck.test.ts`: `AC-F045-3 a daily check pauses tracking for new emails when the CNAME breaks, and resumes once fixed`, `AC-F045-3 a failed certificate or a removed custom hostname pauses tracking too`, `T-057 a pending domain is checked every TRACKING_DOMAIN_PENDING_CHECK_MINUTES until it is active`, `T-057 a check Cloudflare cannot answer keeps the status and is tried again at the next due time`, `T-057 a domain whose workspace is archived leaves the schedule`, `T-057 the checks run as the tracking_domains job of the every-minute Cron Trigger`; `model.test.ts`: `AC-F045-1 a hostname is Pending until the CNAME is seen and the certificate issued, then Active`, `AC-F045-3 once active, a moved CNAME, a failed certificate, a removed or blocked hostname pause it`, `T-057 hostnames, websites and zones`, `CL-SEC-06 the token goes only to Cloudflare's API (or this machine), and the client maps its failures`. jsdom (`apps/app/test/tracking-domains.test.tsx`, 6): `AC-F045-1 the settings page leads to tracking domains`, `AC-F045-1 adding a domain shows the CNAME to add and Pending, then Active after Check now`, `AC-F045-3 a paused domain says new emails are not tracked through it, and what to fix`, `AC-F045-1 before the instance is set up, members are told to ask an instance admin`, `AC-F045-1 an instance admin connects Cloudflare for SaaS; the token is shown only masked`, `CL-UI-03 a refusal says what happened; CL-UI-04 a list that cannot load says so`. F-045 is not completed here (T-060 completes it); FEATURES.md ticks are left to a person.
- Browser (Chromium, `apps/app/e2e/tracking-domains.e2e.ts`, against the real API Worker under `wrangler dev`, the fake BuildBase and the local fake Cloudflare): `AC-F045-1 the instance admin connects Cloudflare for SaaS, adds a domain, sees the CNAME and Pending, then Active`, `AC-F045-2 the API Worker serves the tracking domain: robots.txt, the root redirect, and refuses unknown hosts` (requests with the tracking hostname as Host), `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`: 3 passed.
- Screenshots (`pnpm screenshots`, D-024), each 375 and 1280 px, light and dark: docs/screenshots/tracking-domains/ (`setup` before Cloudflare for SaaS is connected, `` a domain Pending with its CNAME to add, `active` the domain Active): `tracking-domains/setup-375-light.png`, `tracking-domains/setup-375-dark.png`, `tracking-domains/setup-1280-light.png`, `tracking-domains/setup-1280-dark.png`, `tracking-domains/375-light.png`, `tracking-domains/375-dark.png`, `tracking-domains/1280-light.png`, `tracking-domains/1280-dark.png`, `tracking-domains/active-375-light.png`, `tracking-domains/active-375-dark.png`, `tracking-domains/active-1280-light.png`, `tracking-domains/active-1280-dark.png`; docs/screenshots/settings/ (`375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png`: the settings page now shows the Tracking group). The other re-renders differed only in rendering and were not kept.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 95, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1047, db 11, testing 3; budgets API 976 of 3072 KB, app initial JS 244 of 250 KB: the new strings in en.json add 2 KB; the screen itself is a lazy route chunk).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: TRACKING_DOMAINS_MAX, TRACKING_DOMAIN_RECHECK_HOURS, TRACKING_DOMAIN_PENDING_CHECK_MINUTES, TRACKING_DOMAIN_CHECKS_PER_SWEEP (new) and DNS_LOOKUP_TIMEOUT_SECONDS from `@ce/core/constants`; HTTP statuses and unit conversions are named. 04 pass: request bodies and params by zod schemas, every Cloudflare answer parsed with zod, the section by its schema. 05 pass: AppError codes `tracking_domain.*`; a failed scheduled check is logged by code and rescheduled; a failed clean-up is logged. 06 pass: core logger only; ids, codes and statuses logged, never the token (tested). 07 pass (largest new file 245 lines, `tracking-domains.test.ts`; kebab-case; `e2e/screenshots.ts` kept at 300). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-086. 03 pass: one `register` line, one `settingsSections.define` line, one cron job entry, one schema export, the host router in the Worker's `fetch`; other features untouched. 04 pass with CR-086 (the Cloudflare client sits in the feature, as T-028's does; lint passes). 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass with CR-086: no other feature reacts yet, so no event; changes are audited. 07 pass: no timers; the Cron Trigger runs the checks. 08 pass: only new endpoints, a new section, a new job and new exports.
- CL-TEST: 01 pass (AC-F045-1, AC-F045-2, AC-F045-3 named by tests). 02 pass: fake Cloudflare for SaaS, fake clock, fake tokens; the fakes refuse other hosts. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; exact lists in the OpenAPI, cron, alert and migration tests gained the new paths, job and tables, CR-086).
- CL-SEC: 01 pass: every route names its permission; the setup routes need `instance_settings.update` and a recent sign-in. 02 pass: the token only in the instance vault, shown masked, never in answers, logs, settings or tests' snapshots (tested). 03 n/a (no inbound webhook). 04 pass: hostnames and websites are validated, the redirect goes only to the https website an admin saved; screen text rendered by React. 05 n/a. 06 pass: only Cloudflare's API over https (the section refuses any other address except localhost, tested).
- CL-UI: 01 pass (lint; @ce/ui components and existing classes only). 02 pass: no Letter or marker. 03 pass: sentence case, buttons name their action ("Add tracking domain", "Test and save", "Copy target", "Disconnect"), each problem says what to do. 04 pass: skeleton, empty state, problem notices (`CL-UI-04` test). 05 pass: axe in jsdom and Chromium; labelled fields and menu. 06 pass: e2e at 375 and 1280 px in both themes, screenshots. 07 pass (all strings in en.json). 08 pass (data through `@ce/client` hooks only).
- Change requests: CR-086 raised (non-blocking).

### T-058 Link and open tracking

**Status:** done

Kind: backend. Size: M. Features: F-046. Depends on: T-057. Completes: F-046.

Link rewriting with signed tokens, redirects, the open image, controls and region rules.

Steps:

1. Rewrite step in the send renderer.
2. /c and /o handlers; tracking events.
3. Controls at workspace, campaign, step and link level.

Creates: `apps/api/src/features/tracking/**`, `packages/db/src/schema/tracking.ts`

May edit: `packages/db/src/schema/index.ts`, `packages/core/src/events/catalog.ts`, `apps/api/src/features/send/render.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-19: built and tested against the send interface's harness (local D1 and R2, the fake SMTP and IMAP servers from @ce/testing, a fake clock, a random MASTER_KEY), active tracking domains written as T-057 stores them, and requests to the Worker's own `fetch` with fake tracking hostnames; no real host is reached, no mail leaves this machine, no Cloudflare resource was created or changed and CLF_ADMIN_TOKEN was not used. No environment variable or secret (tokens use a key derived from MASTER_KEY), no runtime dependency. Constants added: `TRACKING_USER_AGENT_MAX_CHARACTERS` (512), `TRACKING_PURGE_WORKSPACES_PER_SWEEP` (10), `TRACKING_UNTRACKED_LINKS_MAX` (50), `TRACKED_URL_MAX_CHARACTERS` (2048). Events added: `tracking.open_recorded`, `tracking.click_recorded` (topic `tracking`). Files outside the lists, judgment calls and follow-ups: CR-087.
- Step 1 (rewrite step in the send renderer): `apps/api/src/features/tracking/outgoing.ts` (`trackOutgoing`, called by `send()` between `outgoingMail` and the adapter, so the stored raw copy is what was sent; `send/render.ts` does not exist, CR-087): a cold email is tracked only when the workspace's `tracking` section is enabled, an active tracking domain exists (`trackingHostFor`) and its controls ask; each web link (but untracked ones and the tracking host's own) becomes `https://<host>/c/<message id>.<position>.<HMAC>` with its destination stored in `tracked_links` (`links.ts`, `token.ts`); the open image `https://<host>/o/<message id>.<HMAC>` goes only into an HTML part, never for a recipient whose time zone, address or company domain points to TRACKING_BLOCKED_COUNTRIES (`region.ts`); replies are never tracked, and anything that stops tracking sends the email untracked (logged). Data: `packages/db/src/schema/tracking.ts` (`tracking_controls`, `tracked_links`, `tracking_events`, instance-scoped `tracking_expiry`), migration `0027_tracking.sql`.
- Step 2 (/c and /o handlers; tracking events): `host.ts` (`serveClick`, `serveOpen`, registered with `trackingHostRoutes.define` in `src/http/routes/index.ts`): a click token signed for the host's workspace with a stored link records the click and redirects (302) to the stored URL; anything else is 404 with no Location; an open token of one of the workspace's messages records the open and answers a transparent GIF; GET and HEAD are recorded, other methods 405. `record.ts`: one `tracking_events` row (IP truncated by `ip.ts` to IP_TRUNCATE_V4_BITS / IP_TRUNCATE_V6_BITS, user agent cut at TRACKING_USER_AGENT_MAX_CHARACTERS, Cloudflare country and ASN, `expires_at` after the workspace's retention days) and its event (the row's id is the event's) in one batch with the workspace's `tracking_expiry` entry. `retention.ts`: the `tracking_retention` job of the every-minute Cron Trigger deletes expired events for up to TRACKING_PURGE_WORKSPACES_PER_SWEEP due workspaces a run.
- Step 3 (controls at workspace, campaign, step and link level): the workspace settings section `tracking` (`enabled` off by default, `opens`, `clicks`, `untrackedLinks`, `retentionDays` at most TRACKING_RETENTION_DAYS; `settings.ts`); campaign and step controls in `tracking_controls` (`controls.ts`: step, then campaign, then workspace; untracked links add up; a sequence step's email is found by its idempotency key `<enrolment>:<position>`), with `GET /v1/tracking/controls` (`resources.read`), `PUT /v1/tracking/controls/campaigns/{campaignId}` and `PUT /v1/tracking/controls/sequences/{sequenceId}/steps/{position}` (`campaigns.launch`), audited as `tracking.controls_changed` (`http/`). `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Tests, Workers (`apps/api/src/features/tracking/`, 18): `links.test.ts`: `AC-F046-1 every web link in the text and HTML becomes a tracking URL by position; the destinations are returned to store`, `AC-F046-1 untracked links, the tracking host's own links and anything that is not a web link stay as written`, `AC-F046-2 the open image goes into the HTML part, before </body> when there is one`, `AC-F046-2 opens are never tracked for TRACKING_BLOCKED_COUNTRIES: by time zone, address or company domain`, `AC-F046-1 tokens are signed for one workspace and kind; altered, foreign or made-up tokens are refused`, `AC-F046-3 IP addresses are truncated to IP_TRUNCATE_V4_BITS and IP_TRUNCATE_V6_BITS before storage`; `tracking.test.ts` (sent through `send()` to the fake SMTP server, then requested on the tracking host through the Worker's `fetch`): `AC-F046-1 links are rewritten to signed tokens; destinations are stored server-side and a click redirects there`, `AC-F046-1 open-redirect attempts fail: no destination is ever read from the request`, `AC-F046-1 controls: nothing is tracked unless the workspace enables it; the step beats the campaign; untracked links stay`, `AC-F046-1 replies, workspaces without an active tracking domain and a missing MASTER_KEY send untracked`, `AC-F046-2 the open image is only added to steps with an HTML part and tracking on, never for TRACKING_BLOCKED_COUNTRIES`, `AC-F046-2 the open image records an open and answers a transparent GIF; other tokens are 404`; `retention.test.ts`: `AC-F046-3 IP addresses are truncated before storage and events expire after TRACKING_RETENTION_DAYS`, `AC-F046-3 a workspace that keeps tracking for fewer days has its events deleted sooner`, `AC-F046-3 the retention job runs as tracking_retention of the every-minute Cron Trigger`; `controls.test.ts` (through the API): `AC-F046-2 tracking is off by default: the workspace's tracking setting tracks neither opens nor clicks`, `AC-F046-1 a campaign and a step set their own opens, clicks and untracked links; the list shows both`, `AC-F046-1 unknown campaigns and sequences, bad links and missing permissions are refused`. Every criterion of F-046 is tested (F-046 completed); FEATURES.md ticks are left to a person.
- Integration: the click and open paths run through the Worker's own `fetch` and host router (T-057) against local D1, with emails sent through the real send path; the T-057 browser check `apps/app/e2e/tracking-domains.e2e.ts` still passes (`tracking-domains.e2e.ts`: 3 passed). No screen changed (backend task), so no screenshots (D-024).
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 95, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1065, db 11, testing 3; budgets API 987 of 3072 KB, app initial JS 244 of 250 KB, unchanged: no UI).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: TRACKING_BLOCKED_COUNTRIES, TRACKING_RETENTION_DAYS, IP_TRUNCATE_V4_BITS, IP_TRUNCATE_V6_BITS and the four new constants from `@ce/core/constants`; HTTP statuses and bit widths are named. 04 pass: request bodies and params by zod, tokens parsed strictly, the section by its schema, events by the catalog. 05 pass: AppError codes `tracking.*`; tracking failures on send and on record are logged by code and never fail the send or the redirect; a workspace that cannot be purged is retried next run. 06 pass: core logger only; ids, counts and codes logged, never a URL, address, IP or token. 07 pass (largest new file under FILE_MAX_LINES; `catalog.ts` kept at 300 by merging comment lines; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-087. 03 pass: one `register` line, one `settingsSections.define` line, two `trackingHostRoutes.define` lines, one cron job entry, one schema export, one catalog spread, one call in `send()`. 04 pass: no provider SDK. 05 pass: D1 only through `forWorkspace`/`forInstance`. 06 pass: `tracking.open_recorded` and `tracking.click_recorded` emitted in the same batch as their rows, ids only in payloads; control changes audited. 07 pass: no timers; the Cron Trigger purges. 08 pass: only new endpoints, a new section, a new job, new events and new exports.
- CL-TEST: 01 pass (AC-F046-1, AC-F046-2, AC-F046-3 named by tests). 02 pass: fake mail servers, fake clock, fake hosts, random MASTER_KEY. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; exact lists in the OpenAPI, cron, alert, repository and migration tests gained the new paths, job, tables and migration, CR-087).
- CL-SEC: 01 pass: every route names its permission (`resources.read`, `campaigns.launch`; the section `settings.update`). 02 pass: no secret stored; tokens are HMACs under a key derived from MASTER_KEY, compared in constant time. 03 n/a (no inbound webhook; the tracking paths are public by design and accept only signed tokens). 04 pass: no open redirect (destinations only from `tracked_links`, tested with query parameters, URL-shaped paths, altered and foreign tokens); untracked links validated as http(s); the IP is truncated before storage and never logged. 05 pass: opens never tracked for TRACKING_BLOCKED_COUNTRIES; events expire after the workspace's retention. 06 pass: no outside service.
- Change requests: CR-087 raised (non-blocking).

### T-059 Machine versus person classification

**Status:** done

Kind: backend. Size: M. Features: F-047. Depends on: T-058. Completes: F-047.

Signals data file, classifier, labels, upgrade on reply.

Steps:

1. Versioned signals file.
2. Classifier with request fixtures.
3. Results exclude machine events by default.

Creates: `apps/api/src/features/tracking/classify/**`, `packages/core/src/tracking-signals/**`

May edit: `apps/api/src/events/handlers/index.ts`, `packages/core/src/events/catalog.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-19: built and tested against link and open tracking's harness (local D1 and R2, the fake SMTP and IMAP servers from @ce/testing, a fake clock, a random MASTER_KEY, fake tracking hostnames, requests through the Worker's own `fetch`) and the mailboxes API harness for the route; no real host is reached, no mail leaves this machine, no Cloudflare resource was created or changed and CLF_ADMIN_TOKEN was not used. No environment variable, secret or runtime dependency. Constants added: `TRACKING_DELIVERY_BURST_SECONDS` (60), `TRACKING_CLICK_BURST_SECONDS` (2), `TRACKING_ACTIVITY_EVENTS_MAX` (100). Event added: `tracking.classified` (topic `tracking`). Files outside the lists, judgment calls and follow-ups: CR-088.
- Step 1 (versioned signals file): `packages/core/src/tracking-signals/signals.json` (version 1: relay networks, image proxies, vendor networks, scanner and browser user agents), parsed with zod and compiled by `signals.ts` (`TRACKING_SIGNALS`, `trackingSignalsFrom`); labels and reasons in `labels.ts` (`triggersAutomations` is true for `person` only); `tracking.classified` in `events.ts`, spread into the catalog.
- Step 2 (classifier with request fixtures): `apps/api/src/features/tracking/classify/rules.ts` (`classifyHit`, pure: HEAD, no user agent, scanners, image proxy, relay at or after delivery, vendor networks, a click before any open within the delivery burst, click bursts across links, browser in or out of the burst); `fixtures/requests.ts` (22 labelled requests); `handlers.ts`: `trackingClassifier` on `tracking.open_recorded` and `tracking.click_recorded` stores `label`, `label_reason` and `signals_version` on the `tracking_events` row (migration `0028_tracking_labels.sql`) and emits `tracking.classified` (a burst relabels the earlier click with `previous`); `replyUpgrader` on `triage.completed` (not automatic mail) upgrades the answered message's earlier opens to A person. Registered in `src/events/handlers/index.ts`.
- Step 3 (results exclude machine events by default): `GET /v1/tracking/messages/{messageId}/activity` (`resources.read`, own and shared mailboxes only; `activity.ts`, `http/`): people by default, Machine and unclassified with `include=all`; labels and times only. `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Tests: core `packages/core/src/tracking-signals/signals.test.ts` (4): `AC-F047-1 signals come from a versioned data file of relay networks, vendor networks and scanner user agents`, `AC-F047-1 matches relay networks, image proxies, vendor networks, scanners and browsers`, `AC-F047-1 refuses a file without a version or with a bad pattern list`, `AC-F047-2 only A person triggers automations`. Workers `classify/rules.test.ts` (24): one `AC-F047-1 <fixture>: <label> (<reason>)` per labelled request, `AC-F047-1 the labels follow the signals file: a network added in a new version is a vendor`, `AC-F047-1 a click burst needs another link and another click`. `classify/classify.test.ts` (5, sent through `send()` and requested on the tracking host): `AC-F047-1 opens and clicks are labelled from the signals file, timing and request, with the version used`, `AC-F047-1 several links clicked within a second or two are all a machine, the first one relabelled`, `AC-F047-2 only events labelled A person can trigger automations`, `AC-F047-3 a reply upgrades that message's earlier opens to A person`, `AC-F047-3 a reply without In-Reply-To upgrades the opens of the thread's last sent message`. `classify/activity.test.ts` (3, through the API): `AC-F047-2 reports show people by default; machines and unclassified events only when asked`, `AC-F047-2 lists at most TRACKING_ACTIVITY_EVENTS_MAX events and says there are more`, `AC-F047-2 a message the member may not see, or of another workspace, is 404`. Every criterion of F-047 is tested (F-047 completed); FEATURES.md ticks are left to a person.
- Integration: recorded events delivered to the handlers as the queue consumer does (processed marks, follow-up events in the same batch), against local D1 with real sends and tracking-host requests. No screen changed (backend task), so no screenshots (D-024) and no browser test applies.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 99, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1097, db 11, testing 3; budgets API 993 of 3072 KB, app initial JS 244 of 250 KB, unchanged: no UI).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the delivery burst, click burst and activity size from `@ce/core/constants`. 04 pass: the signals file, event payloads and route params and query parsed by zod. 05 pass: AppError `tracking.message_not_found`; nothing swallowed. 06 pass: core logger only; no user agent, address or IP in events or answers. 07 pass (files under FILE_MAX_LINES; `catalog.ts` kept at 299 by merging one comment). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-088. 03 pass: three `.on` lines, one catalog spread, one route entry in `trackingRoutes`. 04 pass: no outside call. 05 pass: D1 only through the handler's and route's `forWorkspace` repositories. 06 pass: each label is stored with its `tracking.classified` in the handler's batch; handlers never call each other. 07 n/a. 08 pass: only a new endpoint, new nullable columns, a new event and new exports.
- CL-TEST: 01 pass (AC-F047-1, AC-F047-2, AC-F047-3 named by tests). 02 pass: fakes, fake clock, fake hosts and networks. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; the OpenAPI, handler registry and migration exact lists gained the path, handlers and migration, CR-088).
- CL-SEC: 01 pass: the route declares `resources.read`. 02 pass: no secret. 03 n/a (no inbound webhook). 04 pass: user agents are matched by fixed patterns from the shipped file, never executed or echoed; the activity answer leaves out network, address and user agent. 05 pass: activity only for the member's own and shared mailboxes (members' private ones are 404, as results' threads). 06 pass: no outside service.
- Change requests: CR-088 raised (non-blocking).

### T-060 Unsubscribe on tracking domains

**Status:** done

Kind: backend. Size: S. Features: F-045. Depends on: T-057. Completes: F-045.

Serve unsubscribe pages and one-click endpoints from the workspace's tracking domain when present.

Steps:

1. Header builder picks the tracking domain.
2. Host router serves /u on tracking hosts.

Creates: `apps/api/src/features/suppression/hosts/**`

May edit: `apps/api/src/features/suppression/headers.ts`, `apps/api/src/features/tracking-domains/router.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- 2026-11-19: built and tested against link and open tracking's harness (local D1 and R2, the fake SMTP and IMAP servers from @ce/testing, a fake clock, a random MASTER_KEY, active tracking domains stored as T-057 stores them, requests through the Worker's own `fetch` and host router with fake tracking hostnames) and in Chromium against the browser checks' stack (the real API Worker under `wrangler dev`, the fake BuildBase and the local fake Cloudflare for SaaS); no real host is reached, no mail leaves this machine, no Cloudflare resource was created or changed and CLF_ADMIN_TOKEN was not used. No environment variable or secret (the existing MASTER_KEY-derived token key), no runtime dependency, no constant, no event, no migration. Files outside the lists, judgment calls and follow-ups: CR-089.
- Step 1 (header builder picks the tracking domain): `apps/api/src/features/suppression/headers.ts`: `unsubscribeOrigin` answers `https://<host>` for the workspace's active tracking domain (`trackingHostFor`, imported from `tracking-domains/usable.ts` to avoid an import cycle through the event runtime), else the platform's `baseUrl`; a pending or paused domain is never used, and a failed lookup falls back to the platform host (logged) so the send goes on. `unsubscribeHeaders` uses it when given the database; the send interface passes `runtime.db` and its logger through `outgoingMail` (CR-089). The tracking domain is used whether or not link and open tracking is on (REFERENCE.md, Unsubscribe: "tracking or platform host").
- Step 2 (host router serves /u on tracking hosts): `apps/api/src/features/suppression/hosts/serve.ts` (`unsubscribeHostHandler`, registered with `trackingHostRoutes.define(UNSUBSCRIBE_HOST_PATH, unsubscribeHostHandler(unsubscribePages))` in `src/http/routes/index.ts`, beside `/c/` and `/o/`; `router.ts` unchanged): GET and HEAD show the platform's own confirm page and never suppress; a POST (RFC 8058 one-click, or the page's button, told apart by the `confirm` field) suppresses through `unsubscribe()`; only tokens signed for the host's workspace are accepted, so another workspace's, an altered or a made-up token answers the "link does not work" page (404) and suppresses nothing; other methods are 405 (`Allow: GET, HEAD, POST`). The pages and headers (`no-store`, CSP `default-src 'none'` with `form-action 'self'`, `noindex`) come from `http/routes/unsubscribe/` (`unsubscribePages`), so the button posts back to the tracking host. A link already sent keeps working while its domain is paused; the platform host keeps serving every `/u/` link.
- Tests, Workers (`apps/api/src/features/suppression/hosts/hosts.test.ts`, 7, sent through `send()` to the fake SMTP server, then the delivered List-Unsubscribe link requested through the Worker's `fetch`): `AC-F023-1 a cold email's List-Unsubscribe is on the workspace's active tracking domain, signed for its recipient`, `T-060 without an active tracking domain (none, pending or paused) the link stays on the platform host`, `AC-F023-2 GET, HEAD and link scanners only show the confirm page, which posts back to the same host`, `AC-F023-2 a one-click POST on the tracking host suppresses the address at once, everywhere`, `AC-F023-2 the confirm page's button on the tracking host suppresses and records it as the page`, `AC-F045-2 a tracking host serves only its own workspace's links: foreign, altered and made-up tokens do nothing`, `T-060 a link already sent keeps working while its domain is paused; other methods are 405`. T-029's, T-030's, T-057's and T-058's tests pass unchanged (`AC-F023-1 every cold email carries List-Unsubscribe ...` still finds the platform host without a tracking domain). Every criterion of F-045 is tested (AC-F045-1 to AC-F045-3 by T-057's tests, AC-F045-2 also here; F-045 completed); FEATURES.md ticks are left to a person.
- Browser (Chromium, `apps/app/e2e/tracking-domains.e2e.ts`, against the real API Worker under `wrangler dev`; `e2e/tracking-host.ts` answers the page's requests to `http://track.brightside.example/` from the API Worker with that Host, as Cloudflare for SaaS sends it): `AC-F023-2 T-060 a cold email's unsubscribe link works on the tracking domain; another workspace's does not` (confirm page passes axe, Unsubscribe pressed, the answer stays on the tracking host, the stack's D1 holds one `unsubscribed` row; a foreign workspace's link says it does not work); with `unsubscribe.e2e.ts`: 7 passed.
- Screenshots (`pnpm screenshots`, D-024), the unsubscribe confirm page as served on a tracking domain, 375 and 1280 px, light and dark: docs/screenshots/unsubscribe/ (`tracking-host-375-light.png`, `tracking-host-375-dark.png`, `tracking-host-1280-light.png`, `tracking-host-1280-dark.png`). The page's content is the platform's own, unchanged; the other re-renders differed only in rendering and were not kept.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 99, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1104, db 11, testing 3; budgets API 994 of 3072 KB, app initial JS 244 of 250 KB, unchanged: no app code).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: no policy number (HTTP statuses named). 04 pass: tokens parsed strictly by `readUnsubscribeToken` (length, form, signature); the form body read only as a form. 05 pass: a refused token is logged by reason; a failed tracking-domain lookup is logged by code and falls back to the platform host; nothing swallowed silently. 06 pass: core logger only; no address, token or IP logged. 07 pass (new files under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-089. 03 pass: one `trackingHostRoutes.define` line and one import in `src/http/routes/index.ts`; the header builder extended additively (optional `db`, `logger`). 04 pass: no outside call. 05 pass: D1 only through `forWorkspace`/`forInstance` (`trackingHostFor`, `suppress`). 06 pass: `unsubscribe.received` and `contact.suppressed` unchanged, emitted by `suppress` in its batch. 07 n/a. 08 pass: no endpoint, event or schema changed; only new exports.
- CL-TEST: 01 pass (AC-F023-1, AC-F023-2, AC-F045-2 named by tests). 02 pass: fake mail servers, fake clock, fake hosts, random MASTER_KEY. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; no exact list changed).
- CL-SEC: 01 pass: the tracking host's `/u/` is public by design, as the platform's (`PUBLIC`), and acts only on signed tokens. 02 pass: no secret stored; tokens are HMACs under the key derived from MASTER_KEY, verified by `crypto.subtle.verify`. 03 n/a (no inbound webhook). 04 pass: a tracking host accepts only its own workspace's tokens (tested with foreign, altered and made-up tokens); GET never suppresses; nothing from the request is written into the page; CSP, `no-store`, `no-referrer`, `noindex` on every page. 05 pass: only the address hash is kept. 06 pass: no outside service.
- Change requests: CR-089 raised (non-blocking).

### T-061 Outgoing webhooks and public API keys

**Status:** done

Kind: fullstack. Size: M. Features: F-048. Depends on: T-055.

Endpoints, signed deliveries, logs, replay, workspace API keys and the published OpenAPI file.

Steps:

1. Schemas and delivery queue handler.
2. API key auth in the route registry.
3. Settings screens.

Creates: `apps/api/src/features/webhooks-out/**`, `apps/api/src/features/api-keys/**`, `packages/db/src/schema/webhooks.ts`, `apps/app/src/routes/settings/developers/**`

May edit: `packages/db/src/schema/index.ts`, `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`, `apps/api/src/events/queues.ts`, `apps/api/src/platform/settings/registry.ts`, `apps/api/src/http/registry.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-19: built and tested against the Workers harness (local D1, KV and queues, a fake clock, a random MASTER_KEY, a fake webhook receiver in place of the deliveries' `fetch`, fixed role maps in place of BuildBase's) and in Chromium against the browser checks' stack (the real API Worker under `wrangler dev`, the fake BuildBase, and a fake receiver on 127.0.0.1); every delivery went to a local fake, no real host was reached, no Cloudflare resource was created or changed and CLF_ADMIN_TOKEN was not used. No environment variable or secret (signing secrets live in each workspace's vault under MASTER_KEY), no runtime dependency. New: migration `0029_webhooks.sql`, events `webhook.delivered` and `webhook.failed` (version 1, topic `delivery`), id prefixes `whk_` and `dlv_`, five constants (`WEBHOOK_OUT_TIMEOUT_SECONDS`, `WEBHOOK_ENDPOINTS_MAX`, `WEBHOOK_DELIVERIES_PAGE_SIZE`, `WEBHOOK_RETRIES_PER_SWEEP`, `API_KEYS_MAX`). Files outside the lists, judgment calls and follow-ups: CR-090.
- Step 1 (schemas and delivery queue handler): `packages/db/src/schema/webhooks.ts` (`webhook_endpoints`, `webhook_deliveries`, the instance-scoped `webhook_retries` index, `api_keys`); `apps/api/src/features/webhooks-out/`: endpoints with a `whsec_` signing secret kept only in the workspace vault and answered once (`endpoints.ts`), the `webhooks.deliver` handler registered in `src/events/handlers/index.ts` for each type of WEBHOOK_EVENT_TYPES (`tracking.classified` only for the label A person, CR-088) that tries each endpoint's delivery at once and writes it with its outcome, retry and event in one batch (`fanout.ts`, `send.ts`, `deliveries.ts`), signed headers (`Coldmailer-Event-Id`, `-Event-Type`, `-Delivery-Id`, `-Timestamp`, `-Signature: v1=` HMAC-SHA256 of `<timestamp>.<body>`, `signing.ts`), the every-minute `webhook_retries` cron job retrying on RETRY_DELAYS_SECONDS until WEBHOOK_OUT_MAX_HOURS (`retries.ts`), the delivery log and replay (same event id and body) and test deliveries (`/v1/webhook-endpoints`, `http/`).
- Step 2 (API key auth in the route registry): `apps/api/src/features/api-keys/`: keys `cmk.<workspace>.<key>.<secret>` stored as the secret's SHA-256 (compared in constant time), one role each with that role's permissions from BuildBase's maps limited to the maker's own (`roles.ts`, `keys.ts`), `/v1/api-keys` (list, make with a recent sign-in, revoke); `withApiKeys`, `withApiKeysRecentSignIn` and `withApiKeysCaller` (`auth.ts`) wrap the session guards and caller in `src/http/routes/index.ts`, so a Bearer key acts in its own workspace as itself, never with an instance key or on a recent-sign-in route; `src/http/registry.ts` publishes both ways in the OpenAPI file (`securitySchemes` `session` and `apiKey`, `security` on every protected operation); `apps/api/openapi.json` and `packages/client/src/generated/` regenerated.
- Step 3 (settings screens): `apps/app/src/routes/settings/developers/` (lazy-loaded route): add an endpoint and copy its secret once, the endpoints table (show deliveries, send a test event, turn off or on, remove), an endpoint's delivery log with Send again, make an API key for a role and copy it once, the keys table with Revoke; loading, empty and error states; a Developers row on Settings.
- Tests, Workers (`apps/api/src/features/webhooks-out/webhooks.test.ts` 5, `deliveries.test.ts` 5, `apps/api/src/features/api-keys/api-keys.test.ts` 6): `AC-F048-1 adding an endpoint answers its signing secret once and keeps it only in the vault`, `AC-F048-1 each delivery carries the event id and an HMAC-SHA256 signature over timestamp and body`, `AC-F048-1 only endpoints that take the type get it, and a redelivered event is posted once`, `AC-F048-1 CR-088 tracking.classified is delivered only for the label A person`, `AC-F048-1 a failed delivery is retried on the schedule for up to WEBHOOK_OUT_MAX_HOURS (24h), then fails`, `AC-F048-1 a retry that succeeds is delivered; a turned-off endpoint's retries fail`, `AC-F048-2 admins see an endpoint's deliveries, newest first, and replay any one with the same event id`, `AC-F048-2 a test delivery is signed and logged; others' deliveries and members without the permission get nothing`, `AC-F048-3 a key is made for one workspace and role, shown once and stored only as its hash`, `AC-F048-3 a key may use only what its role may, in its own workspace`, `AC-F048-3 a key never makes keys or does what needs a recent sign-in`, `AC-F048-3 revoked, altered, made-up and archived workspaces' keys are refused`, `AC-F048-3 a role grants only its maker's own keys, never BuildBase's or the instance's`, and three `T-061` tests (address rules and recent sign-in, change, turn off and remove, role and API_KEYS_MAX). AC-F048-4 (HubSpot) is T-062's, which completes F-048; FEATURES.md ticks are left to a person.
- Browser (Chromium, `apps/app/e2e/developers.e2e.ts`, 3 passed): `AC-F048-1 AC-F048-2 an admin adds an endpoint, sends a signed test event, sees it delivered and sends it again` (the receiver checks the signature with the secret shown once, and gets the same event id and body again), `AC-F048-3 an admin makes a member API key, shown once; it calls the API as the member role until revoked` (200 on `GET /v1/sequences`, 403 on `GET /v1/api-keys`, 401 once revoked), `CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll`.
- Screenshots (`pnpm screenshots`, D-024), Settings: developers, 375 and 1280 px, light and dark: docs/screenshots/developers/ (`empty-*` and the endpoint with its delivery log and a key, `375-light.png`, `375-dark.png`, `1280-light.png`, `1280-dark.png`); docs/screenshots/settings/ re-rendered with the new Developers row; the other re-renders differed only in rendering and were not kept.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 218, core 99, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1120, db 11, testing 3; budgets API 1009 of 3072 KB, app initial JS 245 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: every limit from @ce/core/constants (five new), HTTP success read from `response.ok`. 04 pass: bodies, params and queries by the routes' zod schemas; keys parsed strictly (`parseKey`); BuildBase's role maps read through the facade's zod-parsed HTTP client. 05 pass: AppError codes `webhook.*` and `api_key.*`; a failed attempt is recorded as a stable code (`http_<status>`, `timeout`, `unreachable`), a failed retry is logged by code and left for the next run, a secret that could not be deleted is logged. 06 pass: core logger only; no secret, key, body or address logged. 07 pass (every file under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-090. 03 pass: one line per registry (routes, handlers loop, cron job, schema index); the session guards wrapped, not edited. 04 pass: no provider SDK; the only outside call is the customer's own endpoint through the injectable `webhookFetch`. 05 pass: D1 only through `forWorkspace`/`forInstance` (the retry index instance-scoped, as tracking domains' hostnames). 06 pass: each delivery's row, retry and `webhook.delivered`/`webhook.failed` in one batch. 07 pass: retries wait in D1 for the cron job, no timers in handlers. 08 pass: only new endpoints, events, fields and `security` in openapi.json; nothing removed or renamed.
- CL-TEST: 01 pass (AC-F048-1 to AC-F048-3 named by tests). 02 pass: fake receiver, fake clock, fixed role maps, fake BuildBase in the browser. 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (none skipped or weakened; exact lists extended as strict as before).
- CL-SEC: 01 pass: every route declares `settings.update`; adding an endpoint and making a key need a recent sign-in, which API keys never pass. 02 pass: signing secrets only in the vault (shown once, last 4 kept), API keys only as SHA-256 hashes; tests check neither appears in lists, rows or the audit log. 03 n/a (no inbound webhook; deliveries are outgoing and signed). 04 pass: endpoint answers are never read or stored beyond the status; redirects are not followed; addresses must be https with a hostname (no IP literal, no credentials). 05 n/a (bodies carry ids only, no mail content). 06 pass: outgoing calls only to endpoints the workspace's admins add, as F-048 defines.
- CL-UI: 01 pass (lint design tokens; the new stylesheet uses tokens only). 02 pass (no Letter type, no marker). 03 pass: sentence case, buttons name their action ("Add endpoint", "Make key", "Send again", "Revoke key"), problems say what happened and what to do. 04 pass: loading skeletons, empty states and error notices for endpoints, deliveries and keys (empty states in the screenshots and e2e). 05 pass: axe clean in both themes at 375 and 1280 px; every control labelled; targets at least 44 px (checkbox gaps widened so targets do not overlap). 06 pass (screenshots, no sideways page scroll). 07 pass: strings in en.json. 08 pass: data only through `@ce/client` hooks.
- Change requests: CR-090 raised (non-blocking).

### T-062 Optional HubSpot adapter

**Status:** done

Kind: adapter. Size: S. Features: F-048. Depends on: T-061. Completes: F-048.

CRM sync and do-not-contact import from HubSpot, off by default, enabled with a workspace key.

Steps:

1. IntegrationAdapter with manifest.
2. Handlers on reply classification.

Creates: `packages/adapters/src/integrations/hubspot/**`

May edit: `packages/adapters/src/registry.ts`, `apps/api/src/events/handlers/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- Built: `packages/adapters/src/integrations/hubspot/` (manifest `hubspot`, kind `crm`, vault entry `crm.hubspot_token`, `allowedFor: ["crm"]`; HTTP client, adapter, errors `crm.key_refused`/`crm.unavailable`/`crm.bad_answer`, types, a fake HubSpot in `fixtures/`), registered in `registry.ts` with the new `crm` kind and use; `apps/api/src/features/crm/` (the `crm` settings section, off by default; key routes and the do-not-contact import at `/v1/crm`; the `crm.sync_interested` handler on `triage.completed` in `src/events/handlers/index.ts`). Files outside the lists and judgment calls: CR-091.
- Tests, unit (`packages/adapters/src/integrations/hubspot/adapter.test.ts` 8): `AC-F048-4 is an optional crm adapter, read from the workspace's own token, that never carries mail`, `AC-F048-4 syncs the company, the contact and one deal of an interested reply, linked together`, `AC-F048-4 a repeated sync adds nothing, and records HubSpot holds are found, never changed`, `AC-F048-4 without a known contact, the company gets the deal; a lost race for a contact finds it`, `AC-F048-4 names the do-not-contact domains of opportunities and customers, page by page, at most the max`, `AC-F048-4 a refused token or scope, a busy, silent or failing HubSpot and an unreadable answer become crm codes, without the token`, and two `T-062` tests (contact properties, unknown settings).
- Tests, Workers integration with a fake HubSpot (`apps/api/src/features/crm/crm.test.ts` 8): `CL-SEC-01 CRMs need settings.read, keys settings.update and a recent sign-in, imports campaigns.launch`, `AC-F048-4 HubSpot is off by default: an interested reply asks nothing of it and imports are refused`, `AC-F048-4 a token alone, or being turned on alone, is not enough`, `AC-F048-4 turned on with the workspace's token, an interested reply syncs its company, contact and one deal`, `AC-F048-4 only interested replies and meeting requests from a known company are synced`, `AC-F048-4 a busy HubSpot retries the event; a refused token dead-letters it for a person to see`, `AC-F048-4 HubSpot's opportunity and customer domains are imported as do-not-contact, once`, `AC-F048-4 removing the token stops the sync`. With T-061's tests, every criterion of F-048 (AC-F048-1 to AC-F048-4) is tested; FEATURES.md ticks are left to a person.
- No screen changed (T-062 lists none), so no screenshots or browser checks; app initial JS unchanged.
- `TURBO_FORCE=true pnpm verify` green (unit: adapters 226, core 99, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1128, db 11, testing 3; budgets API 1014 of 3072 KB, app initial JS 245 of 250 KB).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: two new constants `CRM_TIMEOUT_SECONDS` 15 and `CRM_PAGE_SIZE` 100 from @ce/core/constants; HubSpot's association type ids are named protocol values. 04 pass: every HubSpot answer parsed with zod; route params and bodies by their schemas; the event payload by `parseWith`. 05 pass: stable codes `crm.*`; 401/403, 429/5xx/network and other answers mapped by kind. 06 pass: core logger only; logs carry the provider and booleans, never the token, an address or a name. 07 pass (files under FILE_MAX_LINES; kebab-case). 08 pass. 09 pass: no dependency added.
- CL-ARCH: 01 pass (lint boundaries). 02 pass with CR-091. 03 pass: one line per registry (adapter, handler, settings section, routes). 04 pass: HubSpot is called only in `packages/adapters`, through the injectable `crmFetch`. 05 pass: D1 only through the handler's scoped repository and `forWorkspace`; do-not-contact rows through the campaigns feature's `importDoNotContact`. 06 pass: the handler writes nothing to D1; the import writes in one unit of work. 07 pass: no timers; a busy HubSpot retries through the event bus. 08 pass: only new paths, schemas and the `crm` tag in openapi.json.
- CL-TEST: 01 pass (AC-F048-4 named by tests). 02 pass: fake HubSpot, fake clock, nothing reaches a real host. 03 pass: the adapter runs against its fake for success, idempotence, races, paging and every failure kind (no shared CRM contract exists yet; CR-091). 04 pass (coverage thresholds). 05 pass (none skipped or weakened; exact lists extended as strict as before).
- CL-SEC: 01 pass: reading needs `settings.read`, keys `settings.update` and a recent sign-in, the import `campaigns.launch`. 02 pass: the token only in the vault, answered masked; tests check it never appears in answers or errors. 03 n/a (no inbound webhook). 04 pass: only `https://api.hubapi.com`, no redirects followed, a timeout on every call. 05 pass: only the company's domain and name, the contact's email, names and title and a deal name leave; no mail content (tested). 06 pass: HubSpot is an allowed optional adapter, off until a workspace adds its own key (AGENTS.md).
- Change requests: CR-091 raised (non-blocking).

### T-063 MCP endpoint

**Status:** done

Kind: backend. Size: M. Features: F-049. Depends on: T-055. Completes: F-049.

BuildBase agent stack at /mcp with outreach tools, limited built-ins, autonomy-aware send tools and rate limiting.

Steps:

1. Mount createAgentStack routes on Hono, porting the pinned MCP starter in docs/SOURCES.md.
2. Outreach tools in the MCP registry.
3. Rate limiting binding per user.

Creates: `apps/api/src/mcp/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/index.ts`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- Built: `apps/api/src/mcp/` (`routes.ts`: `POST|GET|DELETE /mcp` and `GET /mcp/server-card`, `GET /.well-known/*`, `POST /v1/mcp/token`, public in the registry and hidden from openapi.json; `stack.ts`: the agent stack per request; `secret.ts`; `rate-limit.ts`; `workspace-api.ts`; `tools/` with the registry `tools/index.ts` and `defineOutreachTool`), the facade `apps/api/src/platform/buildbase/agents.ts`, three `register` lines in `src/http/routes/index.ts`, and the `MCP_RATE_LIMITER` binding in all three environments of `wrangler.jsonc`. Files outside the lists and judgment calls: CR-092.
- Step 1 (port of the pinned starter `c2ac8e8` `src/lib/agent.ts` and the T-004 spike, per `docs/spikes/sdk-on-workers.md`): `createAgentStack` with path `/mcp`, BuildBase's server URL and org id from setup, the API's origin as the site, `builtinTools: "readonly"`, the SDK's discovery cache in KV (`mcp-discovery:`), and the agent token secret derived from MASTER_KEY with HKDF (no new secret, D-024). BuildBase's `applicationTokenUrl` is `POST /v1/mcp/token`: `handleAppTokenRequest` checks BuildBase's JWT with the auth client's secret from the vault and `mintAgentToken` signs the API's own token (audience the requested resource, the grant's session encrypted in `sid`), for a first grant and every refresh.
- Step 2: seven outreach tools in `tools/index.ts`: `list_threads`, `search_threads`, `get_thread`, `get_thread_draft`, `list_waiting_drafts` (read-only), `rewrite_draft`, `queue_reply_for_approval` (write, not destructive). Each calls the API's own route in-process with the granting person's session as the session cookie and the workspace in `X-Workspace-Id`, so the routes' guards, visibility and approval rules decide; refusals become the SDK's structured tool errors (`forbidden`, `not_found`, `conflict`, ...); every answer ends with the SDK's untrusted-data note. No tool approves, undoes, discards or sends: replies wait for a person (Assisted, the only autonomy level built).
- Step 3: `MCP_RATE_LIMITER` (Cloudflare's rate limiting binding, MCP_RATE_LIMIT_REQUESTS 120 per MCP_RATE_LIMIT_PERIOD_SECONDS 60, two new constants) keyed by the BuildBase user after the token check; 429 with `Retry-After`; closed without the binding.
- Tests, Workers integration with an MCP client harness on the fake BuildBase and the real guards (`src/mcp/mcp.test.ts` 9, `src/mcp/tools.test.ts` 4): `AC-F049-1 BuildBase's token request mints a token the MCP endpoint accepts, acting as the granting person`, `AC-F049-1 a refresh mints a new token the same way, with the grant's new session`, `AC-F049-1 refuses a token request BuildBase did not sign`, `AC-F049-1 answers 401 with the RFC 9728 challenge, and the metadata names BuildBase as the authorization server`, `AC-F049-1 refuses an altered token, and a token minted for another resource`, `AC-F049-2 lists the outreach tools and only BuildBase's read-only built-ins`, `AC-F049-2 the server card and discovery documents are served next to the endpoint`, `AC-F049-2 finds and reads threads the person may read, and nothing else`, `AC-F049-2 a tool needs a permission the person holds, in a workspace they belong to`, `AC-F049-3 queue_reply_for_approval sets the reply and leaves it waiting for a person; nothing is sent`, `AC-F049-3 no tool approves, undoes, discards or sends; a stale version is a conflict to read again`, `AC-F049-4 limits each person's requests with the rate limiting binding, answering 429 with Retry-After`, `AC-F049-4 checks the token before counting, and refuses everything without the binding`. Unit-level (`src/mcp/wrangler.test.ts` 5): `AC-F049-4 binds the MCP rate limiter at MCP_RATE_LIMIT_REQUESTS per MCP_RATE_LIMIT_PERIOD_SECONDS` (top level, staging, dev), `AC-F049-4 counts the person, else the session, and never an unknown caller`, `AC-F049-1 is derived from MASTER_KEY: stable, its own, and refused without a key`. F-049 is complete: AC-F049-1..4 all have tests (T-004's spike tests remain for AC-F049-1).
- No screen changed (T-063 lists none), so no screenshots; app initial JS unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (unit: adapters 226, core 99, app 195, client 26, config 236, db 37, testing 109, ui 55; Workers: api 1146, db 11, testing 3; budgets API 1107 of 3072 KB, up 93 KB for the SDK's `/mcp` entry and `handleAppTokenRequest`, app initial JS 245 of 250 KB); `pnpm --filter @ce/client test:e2e` green (3).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass: the two new constants from @ce/core/constants (the binding's numbers checked against them by `wrangler.test.ts`); KV's shortest lifetime is a named platform limit. 04 pass: tool arguments parsed by the SDK from zod schemas, then again by the routes' own schemas; BuildBase's token request is a verified JWT; the MCP body is parsed by the SDK. 05 pass: refusals reach the agent as the SDK's `McpToolError` envelope carrying the route's AppError code; route and stack failures are AppErrors; nothing swallowed. 06 pass: core logger only; failures log method, tool, code and kind, never a token, session or content. 07 pass (largest new source file 121 lines, largest test 160; kebab-case). 08 pass. 09 pass: no dependency added (`@buildbase/sdk` was already in `apps/api`).
- CL-ARCH: 01 pass (lint boundaries: only the facade imports `@buildbase/sdk/mcp` and the root entry). 02 pass with CR-092. 03 pass: tools plug in through `src/mcp/tools/index.ts`, routes through `src/http/routes/index.ts`. 04 pass (no provider calls; BuildBase only through the facade). 05 pass: the MCP code reads no D1; tools go through the routes and their scoped repositories. 06 n/a: no new state change (a queued reply is the existing draft edit with its own audit). 07 n/a. 08 pass: only new, hidden paths; openapi.json unchanged.
- CL-TEST: 01 pass (AC-F049-1..4 named by tests). 02 pass: fake BuildBase, fake rate limiters, real local bindings; nothing reaches a real host. 03 n/a (no adapter). 04 pass (coverage thresholds). 05 pass (none skipped or weakened).
- CL-SEC: 01 pass: the new routes are public by design (the stack verifies the agent's token, BuildBase signs token requests), and every tool runs the target route's own permission and recent sign-in guards as the person. 02 pass: the token secret is derived, never stored or logged; BuildBase's client secret stays in the vault; tests use fake values and check the session never appears in the token. 03 pass: BuildBase's token request is verified (HS256 with the client secret, expiry) before anything else (`refuses a token request BuildBase did not sign`). 04 pass: thread and draft text is returned as data with the untrusted-data note; nothing an agent sends is executed; replies wait for approval. 05 pass: private mailbox content follows visibility (`finds and reads threads the person may read, and nothing else`). 06 pass: only BuildBase (allowed) for discovery.
- Change requests: CR-092 raised (non-blocking). A person must set BuildBase's application token URL and turn on agent sign-in (CR-092 item 3).

### T-064 Hosted mode

**Status:** done

Kind: backend. Size: M. Features: F-050. Depends on: T-055. Completes: F-050.

Credit reserve and settle around research and drafting, quotas, plan-gated features, billing switch by mode.

Steps:

1. Credits helpers in the facade.
2. Wrap research and drafting entry points.
3. Feature flag checks for autopilot, MCP writes and tracking.
4. Suppression scope (CR-048, decided at G1): self-host keeps the instance-wide list; decide with the owner whether hosted mode keeps it instance-wide or per customer, and build that.
5. Charge hosted Workers AI calls to credits (CR-051).
6. Charge Browser Run time (research page reads and the persona agent's reads) and research model calls to hosted credits (CR-069, CR-072, approved by the owner on 2026-11-19); self-host charges nothing.

Creates: `apps/api/src/platform/billing/**`

May edit: `apps/api/src/workflows/research/steps.ts`, `apps/api/src/features/drafting/index.ts`, `apps/api/src/platform/settings/registry.ts`, `apps/api/src/workflows/research/fetch/**`, `apps/api/src/agents/persona-builder/**` (CR-069, approved by the owner on 2026-11-19)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- Built: `apps/api/src/platform/billing/` (`mode.ts`: the instance settings section `billing`, `self_host` by default or `hosted`, and the plan feature and limit slugs; `billing.ts`: `charge`, `allows`, `claim`, `release`; `meter.ts`: Workers AI tokens and Browser Run time per unit of work, and the refusing runner; `worker.ts`: `workerBilling()` on the Worker's bindings with test overrides; `errors.ts`: `billing.insufficient_credits` 402, `billing.feature_not_in_plan` 403, `billing.limit_reached` 402) and the facade's billing calls `apps/api/src/platform/buildbase/billing.ts` (credit reserve, settle and release, the workspace's subscription entitlement, limit claim and release, with the service credential).
- Step 1: credits helpers in the facade (`createBuildBaseBilling`); every reserve carries an idempotency key from the unit of work. Step 2: research steps 1 to 5 (`workflows/research/steps.ts`, `charged`), the drafter (`features/drafting/handlers.ts`), rewrites (`features/drafting/index.ts`) and persona agent turns (`agents/persona-builder/index.ts`) hold credits first and settle at what they used; without credits a run stops as `no_credits`, a rewrite or turn answers 402, a draft lands as Needs your input (`spend_cap`). Step 3: tracking (`trackingSettingsOf`, CR-087's follow-up) and MCP write tools (`mcp/tools/define.ts`) are gated by the plan; `autopilot` is a plan feature with nothing to gate yet (Autopilot is not built). AC-F050-2: mailboxes and tracking domains are claimed against the plan's `mailboxes` and `tracking_domains` limits and given back on removal. Step 4: the suppression list stays instance-wide in hosted mode (owner to confirm, CR-093). Step 5 and step 6: Workers AI tokens (BILLING_TOKENS_PER_CREDIT) and Browser Run time (BILLING_BROWSER_SECONDS_PER_CREDIT) are charged in hosted mode only; self-host charges nothing.
- Tests (Workers pool, fake BuildBase with new plan and limit routes, fake model server, fake web, fake Browser Run, fake Cloudflare, fake SMTP): `src/platform/billing/buildbase-billing.test.ts` (9), `billing.test.ts` (12), `research.test.ts` (2), `drafting.test.ts` (3), `persona.test.ts` (2), `limits.test.ts` (2), `tracking.test.ts` (3), `mcp.test.ts` (3). AC-F050-1: `AC-F050-1 holds credits before each step and settles at the Workers AI tokens it used`, `AC-F050-1 without credits the run stops as no_credits before any page is read or model asked`, `AC-F050-1 a reply draft holds credits first and settles at the Workers AI tokens it used`, `AC-F050-1 without credits no model is asked and the draft waits as Needs your input`, `AC-F050-1 a rewrite is charged, and refused with a clear message when credits run out`, `AC-F050-1 without credits the turn is refused with a clear message and the conversation stays`, `CR-069 CR-072 Browser Run time is charged, answered or not`. AC-F050-2: `AC-F050-2 a mailbox past the plan's limit is refused; removing one gives its place back`, `AC-F050-2 a tracking domain past the plan's limit is refused before Cloudflare is asked`. AC-F050-3: `AC-F050-3 gates autopilot, MCP write tools and tracking by the workspace's plan`, `AC-F050-3 a plan without tracking sends links untouched, even when the workspace turned tracking on`, `AC-F050-3 a plan without agent writes refuses write tools and keeps read tools`. AC-F050-4: `AC-F050-4 an instance is self-hosted, billing off, until an instance admin sets hosted; no code changes`, `AC-F050-4 charges nothing, turns every feature on and counts nothing, without asking BuildBase`.
- No screen changed (backend task), so no screenshots; app initial JS unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (Workers: api 233 files; budgets API 1113 of 3072 KB, up 6 KB; app initial JS 245 of 250 KB); `pnpm --filter @ce/client test:e2e` green (3).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: seven new BILLING_* constants in CONSTANTS.md and `@ce/core/constants`. 04 pass: BuildBase answers parsed with zod; settings value parsed by its section schema. 05 pass: AppErrors with codes; BuildBase outages are `dependency.unavailable`, a refused token `buildbase.api_token_refused`; a claim that cannot be given back after a removal is logged by code, not swallowed silently. 06 pass (no console; no secrets logged). 07 pass (largest new file 166 lines). 08 pass.
- CL-ARCH: 01 pass (lint boundaries; BuildBase only through the facade). 02 pass with CR-093. 03 pass: the `billing` section registered in the settings registry from `src/http/routes/index.ts`. 04 pass. 05 pass (D1 only through the scoped repository and settings). 06 pass: `research.failed` v1 gains the enum value `no_credits` only (CR-093). 07, 08 n/a.
- CL-TEST: 01 pass (AC-F050-1..4 named by tests). 02 pass: fakes only, nothing reaches a real host. 03 n/a (no adapter). 04 pass (coverage thresholds). 05 pass (none skipped or weakened; existing tests unchanged and green in self-host mode).
- CL-SEC: 01 pass: no new route; the mode is changed with the existing instance settings route (`instance_settings.update`). 02 pass: the org API token is read from the vault by the facade and never logged; tests use fake values. 03 pass: plan gates fail closed (no plan, nothing on; an unreadable plan turns tracking off). 04 n/a. 05 pass: idempotency keys stop a retried reserve charging twice.
- Change requests: CR-093 raised (non-blocking). A person must add the slugs `autopilot`, `mcp_writes`, `tracking` (features) and `mailboxes`, `tracking_domains` (limits) to the hosted organisation's plans in the BuildBase console, and confirm with the owner that the suppression list stays instance-wide in hosted mode.

### T-065 Data rights

**Status:** done

Kind: backend. Size: M. Features: F-052. Depends on: T-055. Completes: F-052.

Workspace export to R2 and delete-person-everywhere with suppression hash.

Steps:

1. Export job and route.
2. Delete job across every table with tests proving nothing remains.
3. Deleting a person suppresses the address with reason `deleted` (`suppressAddress`, CR-048) and reindexes the threads whose messages are deleted (their `inbox_search_documents` rows, CR-053).
4. Delete the persona agent conversations that hold a person's words outside D1 (the `PersonaBuilder` Durable Object storage), with the person and with the workspace, and the research page cache in R2 when asked (CR-069, CR-072, approved by the owner on 2026-11-19).

Creates: `apps/api/src/features/data-rights/**`

May edit: `apps/api/src/http/routes/index.ts`, `apps/api/src/events/handlers/index.ts`, `apps/api/src/agents/persona-builder/**`, `apps/api/src/workflows/research/fetch/**` (CR-069, approved by the owner on 2026-11-19)

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-DATA.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested

Evidence:

- Built: `apps/api/src/features/data-rights/` (`export.ts`: every scoped table read EXPORT_READ_ROWS at a time into `tables/<table>.jsonl` plus `manifest.json`, secrets left out; `zip.ts`: a small zip writer with `deflate-raw`, no dependency; `export-job.ts`: `requestExport` (row, audit and `export.requested` in one batch) and the export job `data_rights.write_export`; `person.ts`: everything a workspace holds about a person; `erase.ts`: the deletion batch; `people.ts`: suppress, erase, R2 cleanup, pages, member conversations; `conversations.ts`: persona agent conversations recorded and emptied, and `data_rights.forget_conversations` on `workspace.archived`; `http/`: `POST /v1/exports`, `GET /v1/exports/{id}`, `GET /v1/exports/{id}/file`, `POST /v1/people/delete`, all `data.export`). Schema `data_exports` and `persona_agent_conversations` (migration `0030_data_rights.sql`); events `export.requested`, `export.completed`, `person.deleted` v1.
- Step 1: export job and routes (202, then ready or failed; the zip at `exports/<workspace>/<id>.zip`). Step 2: delete across every table with a test that scans every table of the workspace and the instance for the person's ids, addresses and name. Step 3: each address suppressed with reason `deleted` first (`suppressAddress`, CR-048); the threads leave the inbox counters through `reindexThread` and their `inbox_search_documents` rows (FTS5 entries through the trigger, CR-053). Step 4: a member's persona agent conversations emptied with `userId`, every recorded conversation of an archived workspace on `workspace.archived` (CR-069); the stored pages of their companies' sites deleted with `researchPages: true` (`forgetPages` in `workflows/research/fetch/cache.ts`, CR-072). Follow-ups honoured: tracking events with their labels and tracked links deleted (CR-087, CR-088); webhook deliveries (and retries) whose body names the person deleted; HubSpot copies are out of reach and noted (CR-094).
- Tests (Workers pool, fakes only): `src/features/data-rights/delete-person.test.ts` (6), `export.test.ts` (3), `conversations.test.ts` (2), `zip.test.ts` (2); `packages/db/test/data-rights.test.ts` (2). AC-F052-1: `AC-F052-1 AC-F052-3 produces a zip in R2 with every table for the workspace and a manifest, audited`, `AC-F052-1 a redelivered request writes nothing twice; a busy R2 retries and an export too large fails`, `AC-F052-1 writes files a reader gets back byte for byte`. AC-F052-2: `AC-F052-2 removes the contact, messages, evidence, tracking and drafts everywhere and keeps only the suppression hash`, `AC-F052-2 the inbox counts only what is left: the deleted thread leaves its counters`, `AC-F052-2 an address the workspace never wrote to is still suppressed, and deleting again changes nothing`, `AC-F052-2 deletes the stored pages of their company's site only when asked`, `AC-F052-2 AC-F052-3 deleting a member empties their conversations, audited, and leaves others'`, `AC-F052-2 archiving the workspace empties every conversation it recorded`. AC-F052-3: `CL-SEC-01 AC-F052-3 needs data.export and a recent sign-in`, `CL-SEC-01 AC-F052-3 needs data.export, and a recent sign-in to ask for or download one`, `AC-F052-3 the deletion is audited and announced with hashes and counts only`.
- No screen changed (backend task), so no screenshots; app initial JS unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (Workers: api 237 files; budgets API 1125 of 3072 KB, up 12 KB; app initial JS 245 of 250 KB); `pnpm --filter @ce/client test:e2e` green (3).
- CL-CODE: 01 pass (typecheck; no `any`). 02 pass (lint, no disables). 03 pass: EXPORT_READ_ROWS and R2_DELETE_KEYS_MAX in CONSTANTS.md and `@ce/core/constants`; the zip format's own numbers are named constants. 04 pass: bodies and params zod-parsed; event payloads parsed. 05 pass: AppErrors `data_rights.export_not_found` 404, `data_rights.export_not_ready` 409, `data_rights.export_too_large` 422, `data_rights.person_not_found` 404; a failed export records its code. 06 pass: logs carry counts only, never an address or name. 07 pass (largest new file under 300 lines). 08 pass.
- CL-ARCH: 01 pass. 02 pass with CR-094. 03 pass: routes and handlers through the registries; the persona agent route records conversations (listed in May edit). 04 pass. 05 pass: D1 only through scoped repositories (instance rows through `forInstance`); `containsAny` and `rowOrder` live in `@ce/db`. 06 pass: export state change with `export.requested` and `export.completed`; deletion with `person.deleted` in the same batch. 07 n/a. 08 pass: API only grows (four new paths).
- CL-TEST: 01 pass (AC-F052-1..3 named). 02 pass: fakes and local R2, D1, Durable Objects; fake model server. 03 n/a. 04 pass (coverage thresholds). 05 pass (none skipped or weakened; two exact lists extended).
- CL-SEC: 01 pass: every route `data.export`; exporting, downloading and deleting need a recent sign-in (tested). 02 pass: vault ciphertexts, wrapped keys and API key hashes are not exported (tested). 03 n/a. 04 n/a. 05 pass: only the suppression hash is kept; the event log holds ids and hashes, never an address or name (tested). 06 pass: no outside call.
- CL-DATA: 01 pass (new migration only, locked). 02 pass: both tables have workspace_id, created_at, updated_at and an index starting with workspace_id. 03 pass: exports read by primary key; deletion runs on indexed columns (thread, message, contact, address) except the `containsAny` scans of webhook bodies, evidence and message addresses, a rare admin action. 04 pass: the export id is its event's `evt_` id. 05 pass: zips in R2 at `exports/<workspace>/<id>.zip`.
- Change requests: CR-094 raised (non-blocking). A person should grant `data.export` to the Owner and Admin roles in the BuildBase console (docs/permissions.md).

### T-074 Legal page drafts

**Status:** done

Kind: docs. Size: S. Features: F-054. Depends on: T-055.

Draft the privacy policy, terms of service, acceptable use policy and a data processing addendum outline, clearly marked DRAFT for a lawyer to review.

Steps:

1. Base them on what the product actually stores and does (PRD, REFERENCE, decisions).
2. Include the cold email rules users must follow (opt-out, postal address, no purchased lists from banned sources).
3. Mark every file 'DRAFT: not legal advice; requires review before publication'.

Creates: `docs/legal/**`

May edit: only always-editable files

Checklists: CL-DOCS.

Done when:

- [x] documented
- [x] checklist passed

Evidence:

- Built: `docs/legal/README.md` (what each draft is, placeholders, hosted versus self-hosted), `docs/legal/privacy-policy.md`, `docs/legal/terms-of-service.md`, `docs/legal/acceptable-use-policy.md` and `docs/legal/data-processing-addendum.md` (outline with Annex I description, Annex II security measures and Annex III sub-processors). Every file opens with "DRAFT: not legal advice; requires review before publication" and says a qualified lawyer must review it; each ends with questions for the reviewing lawyer; unsettled facts are `[placeholders]`.
- Step 1: based on what the product stores and does: personal mail skipped before storage (AC-F025-1); vault encryption (ARCHITECTURE); research pages (RESEARCH_MAX_PAGES, robots.txt, PAGE_CACHE_DAYS); tracking off by default, never opens for France, IP prefixes IP_TRUNCATE_V4_BITS and IP_TRUNCATE_V6_BITS, TRACKING_RETENTION_DAYS (D-011, F-046, F-047, `tracking_events` columns); EVENT_RETENTION_DAYS; export and delete-person keeping only the suppression hash (F-052, T-065), HubSpot copies out of reach (CR-094); AI on Workers AI by default with opt-in providers (D-010, D-016); sub-processors Cloudflare and BuildBase, Google and Microsoft for connected mailboxes, Exa, Hunter, ZeroBounce, HubSpot, other model providers and Slack off until a workspace adds its key (D-013, F-048); no analytics or outside scripts.
- Step 2: the acceptable use policy's cold email rules: business contacts only, a lawful basis per person, no purchased, rented, harvested or terms-banned lists, a working opt-out (List-Unsubscribe headers and the body line, F-023), a postal address and opt-out line before launch (campaign checks), truthful sender and subject, immediate suppression everywhere, delete on request, human-volume limits, own domains with SPF, DKIM and DMARC, tracking responsibility.
- Step 3: the DRAFT line is in all five files (`grep -L "DRAFT: not legal advice; requires review before publication" docs/legal/*.md` prints nothing).
- No screen changed (docs task), so no screenshots; app and API bundles unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19, including `packages/config/test/plan-tracking.test.js`.
- CL-DOCS: 01 pass (the drafts read without the code open; product names and constants are explained in place). 02 n/a (no commands in the drafts beyond the check above, which runs as written). 03 n/a (drafts are not published or shown in the app, so no user-visible change and no CHANGELOG.md entry).
- Change requests: CR-095 raised (non-blocking): judgment calls, and follow-ups for T-068 (keep `docs/legal/` off the site until reviewed) and T-069 (export file lifetime). A person must have a qualified lawyer review `docs/legal/` before publication.

### T-066 Self-host deployment

**Status:** done

Kind: docs. Size: M. Features: F-051. Depends on: T-055.

Deploy button, resource setup script, migrations on deploy and the self-hosting guides.

Steps:

1. scripts/setup-cloudflare.mjs creating every resource.
2. Cloudflare build and deploy settings that apply migrations first.
3. Guides: self-hosting, Google app, Microsoft app, domains, tracking domains, upgrades.

Creates: `scripts/setup-cloudflare.mjs`, `docs/self-hosting/**`

May edit: `README.md`, `docs/deploy.md`

Checklists: CL-DOCS.

Done when:

- [x] documented
- [x] checklist passed

Evidence:

- Built: `scripts/setup-cloudflare.mjs` with its parts in `scripts/setup-cloudflare/` (`config.mjs`: reads both `wrangler.jsonc` files, plans the resources under a prefix (default `coldmailer`) and writes `wrangler.self-host.jsonc` for the API (the staging environment's bindings, Workers AI and Browser Run included, every name and id the account's, plus `VECTORIZE`) and the app (`<prefix>-app`, so it finds `<prefix>-api`, D-024), stopping on any binding kind it does not know; `cloudflare.mjs`: Cloudflare's REST API with the person's `CLOUDFLARE_API_TOKEN`, find-or-create per kind, and what a deploy created; `run.mjs`: flags `--prefix`, `--account-id`, `--location`, `--dry-run`, `--deploy`, `--help`, one printed line per resource (`created`, `exists`, `would create`) and the next steps). `apps/api` `deploy:self-host` (`wrangler d1 migrations apply DB --remote --config wrangler.self-host.jsonc && wrangler deploy --config wrangler.self-host.jsonc`) and `apps/app` `deploy:self-host`. Guides `docs/self-hosting/`: `README.md` (token permissions, the script, deploy, `MASTER_KEY` as the only secret, the setup code in the Worker logs, AI Gateway in Settings, AI models, Workers Builds for a copy, why no Deploy button, troubleshooting), `buildbase.md`, `google.md`, `microsoft.md`, `domains.md` (own hosts for app and API, sending domains), `tracking-domains.md`, `upgrades.md`. `README.md` gains a Self-hosting section, `docs/deploy.md` a "Self-hosted instances" section; `CHANGELOG.md` created with the entry.
- Step 1: the script finds or creates D1, R2, KV, the eight queues, a Vectorize index and an AI Gateway, and with `--deploy` deploys the API (migrations first) and the app, which makes Cloudflare create the Durable Object namespaces, Workflows, queue consumers and Cron Trigger; it then lists the namespaces and Workflows and says whether `MASTER_KEY` is set. Running it again creates nothing. Step 2: `deploy:self-host` applies pending migrations before the new version deploys, for `--deploy` and for Workers Builds (settings in the guide). Step 3: the six guides above (D-024: only `MASTER_KEY`; everything else on the setup page).
- Tests (`packages/config/test/setup-cloudflare.test.js`, 11, against a fake Cloudflare account in `fake-cloudflare.js`; nothing reaches Cloudflare): AC-F051-1: `AC-F051-1 creates D1, R2, KV, every queue, Vectorize and AI Gateway on an empty account and prints what it did`, `AC-F051-1 writes a configuration with every staging binding, the account's ids and no staging name or id`, `AC-F051-1 a second run finds everything and creates nothing`, `AC-F051-1 --dry-run only reads and writes nothing`, `AC-F051-1 AC-F051-2 --deploy migrates and deploys the API before the app, then lists what the deploy created`. AC-F051-2: `AC-F051-2 a failed deploy step stops the rest`, `AC-F051-2 the self-host deploy applies pending D1 migrations before it deploys`. AC-F051-3: `AC-F051-3 covers BuildBase, Google and Microsoft apps, domains, tracking domains and upgrades`. AC-F051-4 (a new person in under 60 minutes) is the gate's test (F-051 Testing), not covered here. The generated configurations (prefix `acme`, fake ids) pass `wrangler deploy --dry-run --config wrangler.self-host.jsonc` for both Workers (every binding listed) and Prettier, then were deleted.
- No screen changed (docs and script), so no screenshots; app initial JS and API bundle unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (config 14 files, 247 tests; Workers: api 237 files; budgets API 1125 of 3072 KB, app initial JS 245 of 250 KB, both unchanged), including `packages/config/test/plan-tracking.test.js`; `pnpm --filter @ce/client test:e2e` green (3).
- CL-DOCS: 01 pass (docs/self-hosting reads without the code open; names, paths and settings are explained where used). 02 partial: run as written here: `node scripts/setup-cloudflare.mjs --help`, without a token (exit 2 with the message), with a bad prefix (exit 2), the dry run and full run against the fake account (tests), and `wrangler deploy --dry-run` on the generated files; the commands that need a real Cloudflare account (the script without fakes, `wrangler secret put`, `wrangler tail`, the deploys) were not run, since this task may not touch Cloudflare: the gate's scratch-account run checks them (CR-096). 03 pass: `CHANGELOG.md` entry added.
- Change requests: CR-096 raised (non-blocking): files outside the lists, judgment calls (no Deploy button: Cloudflare's button does not support this monorepo; REST API with a token; generated `wrangler.self-host.jsonc`; Vectorize index bound but unused yet; Workers Builds needs the default prefix) and follow-ups. A person must run docs/self-hosting/README.md on a scratch Cloudflare account at gate G3 (AC-F051-4).

### T-067 Backups and restore

**Status:** done

Kind: docs. Size: S. Features: F-053. Depends on: T-066. Completes: F-053.

R2 versioning in setup, the D1 restore guide with FTS rebuild, and a restore drill script.

Steps:

1. Enable versioning in the setup script.
2. docs/operations/restore.md and a drill script.

Creates: `docs/operations/**`, `scripts/restore-drill.mjs`

May edit: `scripts/setup-cloudflare.mjs`

Checklists: CL-DOCS.

Done when:

- [x] documented
- [x] checklist passed

Evidence:

- Built: `docs/operations/restore.md` (what is backed up where: D1 by Time Travel, R2 without versioning and why its objects are safe, Durable Objects, Vectorize, KV, `MASTER_KEY`; restoring D1 to a minute in eight steps with Wrangler's `d1 time-travel info` and `restore`, the undo bookmark, after a bad migration; the inbox search index and when to rebuild it; the drill on a separate database; exports for longer than 30 days) and `node scripts/restore-drill.mjs` with its parts in `scripts/restore-drill/` (`database.mjs`: D1 through Cloudflare's REST API with the person's token, row counts of every application table, the FTS5 index's health (present, FTS5 `integrity-check`, one entry per search document) and its rebuild from migration 0011's own statements; `drill.mjs`: the timed drill; `keep.mjs`: `keep` and `reapply`). Commands: `check`, `drill --overwrite <name>`, `keep --since <time> --out <file>`, `reapply --file <file>`, `rebuild-search [--force]`.
- Step 1: R2 has no object versioning to enable (PutBucketVersioning is not implemented; no API or Wrangler command), so the setup script now says so for the bucket and points to the guide; CR-097 (2) asks to reword AC-F053-2 accordingly. Step 2: the guide and the drill script above.
- CR-094 follow-up: the guide says a restore brings back people deleted since the restore point and forgets suppressions made since (unsubscribes, bounces, deletions), and step 3 saves them first (`keep`: suppressions by hash, `person.deleted` events by contact id, never an address), step 5 puts the suppressions back (`reapply`, INSERT OR IGNORE, so a first reason stays) and lists the deleted contacts that came back with their BuildBase workspace ids, to delete again with `POST /v1/people/delete` as a signed-in Owner or Admin.
- Tests (`packages/config/test/restore-drill.test.js`, 10, against T-066's fake Cloudflare account; its D1 is `fake-d1.js`, a real SQLite database through `node:sqlite` with every migration applied and Time Travel kept as file copies; nothing reaches Cloudflare): AC-F053-1: `AC-F053-1 the drill restores D1 to its bookmark with Time Travel and finds the search index whole`, `AC-F053-1 check finds a damaged search index, rebuild-search makes it whole and searchable again` (the triggers index and remove messages again afterwards), `AC-F053-1 rebuild-search makes a missing index again from migration 0011`, `AC-F053-1 rebuild-search leaves a whole index alone unless forced`, `AC-F053-1 the guide restores D1 with Time Travel and rebuilds the search index`; AC-F053-2: `AC-F053-2 the setup script says R2 has no object versioning and points to the restore guide`; AC-F053-3: `AC-F053-3 the drill prints how long each step and the whole drill took`, `AC-F053-3 the drill runs only on a database named twice, and changes nothing otherwise`; CR-094: `CR-094 keep and reapply bring back suppressions and person deletions made after the restore point`; and the refusals without a token, a known command or a database. AC-F053-3's timed run on staging belongs to gate G3.
- No screen changed (docs and scripts), so no screenshots; app initial JS and API bundle unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (config 15 files, 257 tests; Workers: api 237 files; budgets API 1125 of 3072 KB, app initial JS 245 of 250 KB, both unchanged), including `packages/config/test/plan-tracking.test.js`; `pnpm --filter @ce/client test:e2e` green (3).
- CL-DOCS: 01 pass (docs/operations/restore.md reads without the code open; each command says what it changes, links docs/self-hosting/ rather than repeating it). 02 partial: run as written here: `node scripts/restore-drill.mjs --help`, `check` without a token (exit 2 with the message), `drill` without `--overwrite` (exit 2, nothing called), every command against the fake account (tests), and `wrangler d1 execute`, `d1 time-travel restore` and `d1 export --help` to confirm the flags the guide uses (`--yes`, `--bookmark`, `--timestamp`, `--compatibility sqlite3_cli_only`); the commands that need a real Cloudflare account (the script without fakes, `d1 create`, `d1 time-travel`, `d1 export`, the drill itself) were not run, since this task may not touch Cloudflare: the gate's drill on staging covers them. 03 pass (CHANGELOG.md entry under Added).
- Change requests: CR-097 raised (non-blocking): files outside the lists, AC-F053-2 cannot be met as written (R2 has no versioning; rewording proposed), judgment calls (rebuild indexes subject, sender and recipients only; `keep` and `reapply` for CR-094) and follow-ups (a body re-index job, no single send switch, the timed drill at G3). A person must approve CR-097's rewording of AC-F053-2 and run the drill on staging at gate G3 (AC-F053-3).

### T-075 Official domains cutover

**Status:** done

Kind: setup. Size: S. Features: F-051. Depends on: T-066. Completes: F-051.

A script and checklist to move from workers.dev to the official domains without a rebuild.

Steps:

1. scripts/switch-domains.mjs: attach custom domains to both Workers, update app config and API settings through the API, with --dry-run.
2. Follow docs/DOMAINS.md; list the BuildBase and Google console changes the person must make.

Creates: `scripts/switch-domains.mjs`, `scripts/__tests__/switch-domains.test.mjs`

May edit: `docs/DOMAINS.md`, `package.json`

Checklists: CL-CODE, CL-ARCH.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] documented

Evidence:

- Built: `node scripts/switch-domains.mjs --app-host <host> --api-host <host> [--prefix] [--account-id] [--dry-run | --check]` (`pnpm switch-domains`), with its parts in `scripts/switch-domains/` (`account.mjs`: host and naming rules, the zone that holds a host, a Worker's plain-text variables and the overrides that still pin workers.dev; `checks.mjs`: the live checks and the console steps). Through Cloudflare's REST API with the person's `CLOUDFLARE_API_TOKEN` (the helper of `scripts/setup-cloudflare/cloudflare.mjs`, which gains `put`), it finds the zone holding both hosts, reads both Workers, refuses a host attached to another Worker or with a DNS record, attaches each missing custom domain (`PUT /accounts/{id}/workers/domains`; one already attached is left alone), then checks the new hosts: API `/health`, both `/config.json` answers name the new API, and a CORS preflight from the new app origin is allowed. It prints any `API_BASE_URL` or `APP_ORIGINS` variable still naming the old hosts and the BuildBase, Google and Microsoft changes with the hosts filled in, and exits 1 until all checks pass and nothing is left to change. `--dry-run` only reads; `--check` only checks and needs no token. Every Cloudflare and config answer is parsed with zod; the token is never printed.
- Step 1: attaches the custom domains to both Workers; "update app config and API settings" is met with no write and no rebuild under D-024 when the hosts are named alike in one zone (the app swaps `app` for `api`, the API derives its base URL and allowed origins from its host), which the script requires and then verifies through the live APIs; writing saved app origins needs an instance admin session and writing Worker variables would replace whole binding lists, so both are listed for the person instead (CR-098 (2)). Step 2: docs/DOMAINS.md rewritten to follow: before you start (zone, naming, no DNS record, tracking-domain zone, token permissions), the dry run, the run, `--check`, the BuildBase (sign-in return address `<app>/sign-in`, webhook, MCP token URL), Google (redirect URI, push subscription) and Microsoft (redirect URI) changes, the manual sign-in and mailbox round trip, and retiring workers.dev. `CHANGELOG.md` entry added.
- Tests (`scripts/switch-domains/test/switch-domains.test.mjs`, 9, `node --test` via `pnpm test:scripts`, run by `pnpm test:workers` in `pnpm verify`; against a fake Cloudflare account and fake new hosts, nothing reaches Cloudflare or the network): `AC-F051-3 attaches both custom domains, checks the new hosts and lists the console steps`, `AC-F051-3 --dry-run only reads and attaches nothing`, `AC-F051-3 a second run finds both domains attached and changes nothing`, `AC-F051-3 names Worker variables that still pin the old hosts and fails until they change`, `AC-F051-3 reports when the API refuses the new app origin`, `AC-F051-3 --check only checks, needs no token and asks to wait for a certificate`, `AC-F051-3 refuses hosts that are not named alike, a workers.dev host and a missing token`, `AC-F051-3 stops on a host with a DNS record or another Worker's domain, attaching nothing`, `AC-F051-3 docs/DOMAINS.md runs the script and lists the BuildBase, Google and Microsoft changes`. F-051's other criteria stay tested by T-066 (AC-F051-1, AC-F051-2); AC-F051-4 is the gate's test (F-051 Testing). Run here also: `--help` (exit 0), no token (exit 2), hosts not named alike (exit 2). Not run against Cloudflare (the official domains are not owned or attached yet; CR-098 (3)).
- No screen changed (script and docs), so no screenshots; app initial JS and API bundle unchanged.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-19 (config 15 files, 257 tests; Workers: api 237 files; `test:e2e-real` 33 and `test:scripts` 9 passing; budgets API 1125 of 3072 KB, app initial JS 245 of 250 KB, both unchanged), including `packages/config/test/plan-tracking.test.js`.
- CL-CODE: 01 pass (`pnpm typecheck`; the new `.mjs` files also pass `tsc` with `checkJs` under the config package's Node settings). 02 pass (`pnpm lint`, no disables). 03 pass (no policy numbers; the script has none). 04 pass (Cloudflare answers and both `/config.json` answers parsed with zod). 05 pass for a script: errors are `Error`s with Cloudflare's code and message, never the token, caught once at the entry point with exit 1; none swallowed (a fetch failure becomes a failed check with its message). 06 pass (no console; output through the passed `say`, no token or secret printed; tested). 07 pass (files under FILE_MAX_LINES, kebab-case; the listed `scripts/__tests__/` breaks the rule, so the test is in `scripts/switch-domains/test/`, CR-098 (1)). 08 pass. 09 pass (no new dependency; `zod` is already a root dev dependency).
- CL-ARCH: 01 pass (the test does not import `packages/config/test/fake-cloudflare.js` across the boundary; it builds a fake of the same shape). 02 pass with CR-098 (files outside the lists named there). 03 n/a (a script, no registry). 04 n/a for a deploy script outside the Workers, like T-066's and T-067's (Cloudflare's REST API, with the person's token). 05, 06, 07 n/a (no D1, events or mailbox work). 08 pass (no endpoint, field or event changed).
- Change requests: CR-098 raised (non-blocking). A person must, once the official domain is on Cloudflare, run `node scripts/switch-domains.mjs --app-host app.<domain> --api-host api.<domain> --dry-run`, then without `--dry-run`, make the BuildBase, Google and Microsoft changes it prints, and run `--check` until it passes.

### T-068 Project site and docs

**Status:** done

Kind: frontend. Size: M. Features: F-054. Depends on: T-066. Completes: F-054.

Astro and Starlight site built from docs/, landing page and changelog, no outside resources.

Steps:

1. apps/site with @ce/ui tokens and fonts.
2. Docs collection pointing at docs/.
3. Link checker in `pnpm verify`.

Creates: `apps/site/**`

May edit: only always-editable files

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- Built: `apps/site` (`@ce/site`), a static Astro 7.4.13 and Starlight 0.43.1 site (both on D-018's list): the landing page (`src/pages/index.astro`, after `design/screens/Home.dc.html`: hero with the AnnotatedLetter example, the six steps, Review and Inbox screenshots from `docs/screenshots/` in the visitor's theme, the guardrails table worded from `docs/plan/CONSTANTS.md`, the open-source band with the setup commands, FAQ), the docs and the changelog (Starlight, with the wordmark as site title and docs set as `ce-prose`), Starlight's 404 page and search (Pagefind, served from the site), `robots.txt` and the app icon as favicon. Theme: `data-theme` on `<html>` from the docs' saved choice or the system's, light and dark.
- Step 1: `src/styles/theme.css` imports @ce/ui's generated `tokens.css`, `fonts.css` and `components.css` (no copies; through the `ce-ui-src` alias, CR-099); `src/styles/starlight.css` maps every Starlight colour, font and shadow onto the tokens; `site.css` uses tokens only. The woff2 fonts in the build are byte-identical to `packages/ui/fonts/`.
- Step 2: the `docs` collection uses `src/lib/docs-loader.ts`, which reads the files listed in `src/lib/published-docs.ts` from the repository at build time (title from the first heading, description from the first paragraph, relative `.md` links rewritten to site paths, links to unpublished files made plain text, code blocks and tables focusable) and writes the docs home that lists them: `docs/self-hosting/**`, `docs/configuration.md`, `docs/DOMAINS.md`, `docs/operations/restore.md`, `docs/permissions.md`, `CHANGELOG.md`. `docs/legal/` is never published (CR-095), nor `docs/plan/`, `docs/gates/`, `docs/spikes/`.
- Step 3: `apps/site/scripts/check-links.mjs` checks every link, image, script, stylesheet and `#fragment` in `dist/` (other hosts are not fetched); the site's `test` script builds first, so `pnpm verify` builds the site and runs it (`pnpm --filter @ce/site check-links` alone).
- Tests (`apps/site/test/`, 19): AC-F054-1: `AC-F054-1 builds to static files only: pages, styles, scripts, fonts and images`, `AC-F054-1 uses @ce/ui's tokens in both themes and its self-hosted fonts`. AC-F054-2: `AC-F054-2 publishes a page for every listed docs file, titled from its Markdown`, `AC-F054-2 builds each page from the docs file as it is now, so docs changes ship with the code`, `AC-F054-2 leaves the legal drafts, the plan and the gate notes off the site (CR-095)`, `AC-F054-2 turns links to unpublished files into plain text, legal drafts included (CR-095)`, `AC-F054-2 points links between published docs at their pages, keeping anchors`, `AC-F054-2 leaves outside links, anchors, images and code alone`, `AC-F054-2 takes the title from the first heading and the description from the first paragraph`, `AC-F054-2 keeps underscores in names such as MASTER_KEY`. AC-F054-3: `AC-F054-3 loads no script, stylesheet, font, image or frame from another host`, `AC-F054-3 has no analytics, outside fonts or tracking anywhere in the build`. Link checker: `every link, image, script and #fragment on the site resolves (link checker)` plus two checker tests on fixture sites; guardrails read from CONSTANTS.md (2); `CL-UI-01 the site's own styles and pages use tokens, not raw colours`; `CL-UI-05 makes code blocks and tables focusable so they scroll from the keyboard`.
- Browser checks (`apps/site/e2e/site.e2e.ts`, `pnpm --filter @ce/site test:browser`, 7, green): `AC-F054-3 CL-UI-05 CL-UI-06 every page passes axe, fits <width>px and loads nothing from outside (<theme>)` for 375 and 1280 px, light and dark, on the home, docs home, self-hosting guide, changelog and 404 pages (404 status checked); `AC-F054-1 sets the landing page in @ce/ui's fonts and tokens`; `CL-UI-05 the phone menu opens from the keyboard and lists the docs`; the docs theme choice carries to the landing page. Named `test:browser`, not `test:e2e`, because `packages/config/test/verify.test.js` fixes the root e2e suites (CR-099).
- Screenshots (D-024, `pnpm --filter @ce/site screenshots`): `docs/screenshots/site/{home,docs,guide,changelog,not-found}-{375,1280}-{light,dark}.png` (20; full pages, except the guide's first screen).
- `TURBO_FORCE=true pnpm verify` green on 2026-11-20 (run as format:check, lint, typecheck and test in one run, then test:workers and budget after the first run hit the session's command time limit): site 5 files, 19 tests; config 15 files, 262 tests; Workers tests and scripts green; budgets API 1125 of 3072 KB, app initial JS 245 of 250 KB, both unchanged (the site is a separate package; nothing in apps/app changed), including `packages/config/test/plan-tracking.test.js`.
- CL-CODE: 01 pass (`pnpm typecheck`, strict, no `any`). 02 pass (`pnpm lint`, no disables; the build removes Astro's generated `.astro/` types, which the repository ESLint config would otherwise lint, CR-099). 03 pass (policy numbers come from CONSTANTS.md; only unit conversions in `guardrails.ts`). 04 n/a (no runtime boundary: build-time reads of repository files). 05 partial: build-time failures throw plain `Error` (the site may not import `@ce/core`'s AppError); a missing constant fails the build with its name. 06 pass (no console). 07 pass (kebab-case, under FILE_MAX_LINES). 08 pass. 09 pass (astro and @astrojs/starlight, D-018).
- CL-ARCH: 01 pass (`apps/site` imports only @ce/ui among internal packages, lint boundaries). 02 pass with CR-099 (new files only under `apps/site/**`; edits only to always-editable files). 03 pass (published pages come from one list; no other feature touched). 04, 05, 06, 07, 08 n/a (no provider calls, D1, events, mailboxes or API).
- CL-TEST: 01 pass (each of AC-F054-1 to 3 has tests named with its id; F-054 complete together with T-074). 02 pass (no network: the build and checks read local files; the browser checks serve `dist/` locally and fail on any outside request). 03 n/a. 04 pass by review (every function in `src/lib/` and the link checker is exercised by the tests above; the site package has no coverage tool). 05 pass.
- CL-UI: 01 pass (tokens and `ce-` classes only; test above, since lint does not read `.css` and `.astro`). 02 pass (Letter type only in the example email; the marker only on its quoted evidence). 03 pass (sentence case; buttons name their destination; the 404 page says what happened and offers search). 04 n/a for data views (static pages); the 404 page is checked. 05 pass (axe clean in both themes at both widths, visible focus rings, 44px targets, keyboard menu). 06 pass (375 px with no sideways scroll, light and dark, screenshots). 07 n/a (the messages file is the app's; site copy lives in its pages, CR-099). 08 n/a (no data fetching).
- `CHANGELOG.md` entry added. Change requests: CR-099 raised (non-blocking): the published docs list, @ce/ui plain-CSS exports, constants read from CONSTANTS.md, landing page scope, no site URL yet (sitemap, canonical, social images, JSON-LD, `llms.txt`), `test:browser` outside the root e2e, `.astro/` removal, lockfile peer resolution, and follow-ups: Node 22.23.4 or later for astro, and deploying the site (Worker, `wrangler.jsonc`, official domain), which this task did not do.

### T-069 Security and performance pass

**Status:** done

Kind: review. Size: M. Features: F-001. Depends on: T-056, T-059, T-060, T-062, T-063, T-064, T-065, T-067, T-068, T-074, T-075, T-079, T-080, T-081.

Walk CL-SEC and CL-PERF across the codebase, fix findings within each task's files or file change requests.

Steps:

1. Dependency audit and licence check.
2. Bundle and latency budgets measured.
3. Write docs/reviews/launch-review.md.
4. Security review of the own SMTP and IMAP clients in `packages/adapters/src/mail/smtp-imap/` (D-025, CR-044): TLS on 465 and 993, STARTTLS required on 587 with no password before TLS, parsing of server answers and IMAP literals, timeouts and error mapping.
5. MASTER_KEY and unsubscribe links (CR-048): before launch, either add a key version to `/u/{token}` links so MASTER_KEY can rotate, or state in docs/deploy.md that MASTER_KEY must never rotate once links are sent.

Creates: `docs/reviews/launch-review.md`

May edit: `docs/deploy.md` (CR-048, approved by the owner on 2026-11-16)

Checklists: CL-SEC, CL-PERF.

Done when:

- [x] documented
- [x] checklist passed

Evidence:

- Built: `docs/reviews/launch-review.md` (summary, the five steps, the CL-SEC and CL-PERF walk, follow-ups). Fixes in the files of the tasks that own them (CR-100): `MailConnection` (`packages/adapters/src/mail/smtp-imap/connection.ts`) reads into one doubling buffer and resumes its line search, so a large IMAP answer read in small chunks costs linear time instead of a copy of everything per chunk (2 MB in 1 KB chunks: about 1.1 s before, 26 ms now); workspace export zips are deleted EXPORT_RETENTION_DAYS (7, new constant) after they are written by the `export_retention` step of the every-minute Cron Trigger at the top of each hour, which clears the row's object key (`apps/api/src/features/data-rights/retention.ts`, CR-095); `apps/app/public/_headers` sends `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff` and a referrer policy on the app's static files and SPA fallback; the Developers screen says "1 attempt"; the privacy policy draft and DPA outline state the export lifetime.
- Step 1: `pnpm audit --prod` no known vulnerabilities; `pnpm audit` two moderate advisories in development-only tools (`esbuild` under drizzle-kit, `minimatch` under typescript-eslint). `pnpm licenses list --prod`: permissive licences only in anything shipped; LGPL `libvips` is a build-time dependency of the project site. Step 2: API bundle 1126 of 3072 KB gzip, app initial JS 245 of 250 KB gzip; inbox list p95 12 ms (median 10 ms) on 2,400 seeded threads against INBOX_LIST_P95_MS 300 (local simulator). Step 3: the review. Step 4: TLS on 465 and 993, STARTTLS required on 587 before AUTH with pre-TLS bytes dropped, `z.email()` addresses and literal-or-quoted IMAP strings (no command injection), strict reply parsing, MAIL_SERVER_TIMEOUT_SECONDS on every wait, error mapping: pass; buffering fixed; no cap on an answer's size recorded (low). Step 5 (CR-048): MASTER_KEY never rotates once set, stated with the reasons in docs/deploy.md ("MASTER_KEY never changes").
- Tests: `packages/adapters/src/mail/smtp-imap/connection.test.ts` (`reads lines split anywhere, a CRLF split across chunks included`, `reads a large literal sent in many small chunks, then the line after it`, `keeps nothing the server sent before STARTTLS`); `apps/api/src/features/data-rights/retention.test.ts` (`CL-SEC-05 deletes an export's zip after EXPORT_RETENTION_DAYS and marks its row`, `CL-SEC-05 runs as export_retention of the every-minute Cron Trigger`); the cron job lists in `cron/outbox-sweep.test.ts` and `observability/alerts.test.ts`; `apps/app/e2e/app.e2e.ts` (`AC-F015-1 a deep link reloads through the SPA fallback, inside the shell` now checks the headers; the static-build test accepts `_headers`); `apps/app/e2e/developers.e2e.ts` (checks "1 attempt, answered 200").
- Screenshots (D-024): `docs/screenshots/developers/{375,1280}-{light,dark}.png` re-rendered; other re-rendered screens reverted.
- `TURBO_FORCE=true pnpm verify` green on 2026-11-20 (budgets API 1126 of 3072 KB, app initial JS 245 of 250 KB), including `packages/config/test/plan-tracking.test.js`; `pnpm --filter @ce/app test:e2e` for `app.e2e.ts` and `developers.e2e.ts` green (17).
- CL-SEC: 01 pass (route registry and guard tests; recent sign-in in each sensitive feature's tests). 02 pass by review (vault, masking logger; a search of every tracked file found only fake secrets, no `.dev.vars` or key file tracked); no automated secret scan exists yet (follow-up). 03 pass (BuildBase, Gmail, Graph and setup code verified before parsing, replays rejected, integration tests). 04 pass (no raw HTML or eval; manual redirects; model output schema-parsed; app framing headers fixed). 05 pass (personal mail filtered, visibility tests; export zips now expire). 06 pass by review (every outside host is on AGENTS.md's list or named by the person); no codebase-wide egress test yet (follow-up).
- CL-PERF: 01 pass (`pnpm budget`). 02 pass (`apps/api/src/features/inbox/perf.test.ts`, p95 12 ms).
- Change requests: CR-100 raised (non-blocking): files outside the lists, judgment calls (MASTER_KEY never rotates; hourly R2 listing for export retention; `_headers` without a script CSP) and follow-ups (CR-094 export memory, CR-090 webhook delivery retention, CR-089 removed tracking domains, CR-092 MCP CORS, secret scan and egress tests, SMTP and IMAP answer cap, key versions after launch). A person must verify the ASNs in `signals.json` (CR-088) and decide CR-089.

### T-070 Gate G3: launch

**Status:** in review

Kind: gate. Size: S. Features: F-044, F-045, F-046, F-047, F-048, F-049, F-050, F-051, F-052, F-053, F-054. Depends on: T-069.

Launch readiness and stop for human approval.

Steps:

1. Run CL-GATE.
2. Write docs/gates/G3.md: a new person deploys from the README in under 60 minutes, restore drill timed, security review linked.
3. Real data owed since G1 and G2 (D-022, waived at G2 by the owner on 2026-11-19, CR-073, CR-075): run the 50-company sample from `data/eval/companies/target-companies.csv` end to end on staging and report its approval rate and unedited share, and run `pnpm eval:real` (with angles, T-081) on the owner's triage, drafting, fit and angle sets in `data/eval/`, pasting the report into G3.md; until T-081 is done, report the owner's hand scores of 20 to 30 real first emails instead. A synthetic set cannot pass this step; if the owner's data is missing, stop and ask for it.

Creates: `docs/gates/G3.md`

May edit: only always-editable files

Checklists: CL-GATE.

Done when:

- [ ] checklist passed
- [x] documented
- [ ] human approved

Evidence:

- 2026-11-20: gate walked; `docs/gates/G3.md` written (what P3 built per task, the security review linked, tests, simulation, synthetic and real evaluation status, staging checks, CL-GATE results, the steps that need a person with exactly what to do, a demo on staging, the BuildBase console and Cloudflare actions, open change requests split into owner decisions before launch and non-blocking, waivers the owner might consider, risks). Set to `in review`. "checklist passed" is left unticked: CL-GATE-02 and CL-GATE-03 are not fully met, step 2's newcomer deploy and timed restore drill need a person, and step 3 could not be done (below). "human approved" is for a person.
- Dependencies: T-069 is `done`, as is every P3 task (T-079, T-080, T-081, T-056 to T-069, T-074, T-075).
- Step 2: security review linked (`docs/reviews/launch-review.md`, T-069). Not done, needs a person: a person new to the project self-hosting from docs/self-hosting/README.md in under 60 minutes (AC-F051-4, CR-096) and the restore drill timed on staging (AC-F053-3, CR-097); G3.md says exactly how. The drill and setup scripts pass their tests against a fake account in `pnpm verify`.
- Step 3, real data: MISSING, the owner is asked for it. `data/eval/` holds only `synthetic/` (no `companies/target-companies.csv`, no owner triage, drafting, fit or angle set), so the 50-company sample, its approval rate and unedited share, and `pnpm eval:real` were not run, and no hand scores exist. No synthetic sample was made (it cannot pass) and no real model or outside service was called. Synthetic floors pass in `pnpm verify` on sets and scorers unchanged since G2 (D-022: never a gate result).
- Simulation: `pnpm --filter @ce/api test:simulation` passed in 115 s: seed 41, 500 enrolments, 969 sends, 310 replies, 147 out-of-office (27 over an untriaged reply), 3,627 checks, 939 wakes, 5,805 events, 287 stopped, 158 completed, 0 violations.
- CL-GATE: 01 pass with notes (every P3 task `done`; every open change request non-blocking; owner decisions before launch listed in G3.md). 02 partly met: `TURBO_FORCE=true pnpm verify` green (unit: adapters 229, core 99, app 195, client 26, config 262, db 39, testing 109, ui 55, site 19; Workers: api 1197 in 238 files, db 11, testing 3, e2e-real dry run 33, switch-domains scripts 9; budgets API 1126 of 3072 KB, app initial JS 245 of 250 KB) and `pnpm test:e2e` green in 920 s (ui 18, client 3, app 103 in 19 files), plus `pnpm --filter @ce/site test:browser` 7 passed; not met: `origin/main` is at `455fc96`, 182 commits behind (an ancestor) and Workers Builds is not connected. 03 not run (staging setup incomplete). 04 written for review (G3.md, "Needs a person" and "Demo on staging"). 05 pass: every P3 task naming CL-SEC (T-079, T-080, T-056 to T-065, T-069) or CL-UI (T-079, T-080, T-057, T-061, T-068) has results in its evidence, none failed; T-069 also CL-PERF.
- Staging over HTTPS (2026-11-20, deployed at `310d85e`, API version `b9705f67`, app version `ef2978ba`): API `/health` 200 (vault ok, setup required, admin not claimed); `/config.json` 503 `config.not_configured` (expected before setup); `/v1/setup/status` 200 (`required`, `setup_code`, vault ready); `/openapi.json` 200 and identical to `apps/api/openapi.json` (139 paths); CORS preflight 204 with credentials for the app's origin, no allow-origin for another; `/mcp`, `/mcp/server-card`, `/.well-known/oauth-protected-resource/mcp` and `/u/…` 503 `setup.required`. App `/config.json` 200 naming the API; `/`, `/setup`, `/inbox` 200 with `X-Frame-Options: DENY`, `frame-ancestors 'none'`, nosniff and the referrer policy. Headless Chromium (Playwright 1.63.0): `/`, `/setup`, `/inbox`, `/settings/developers`, `/settings/tracking-domains`, `/campaigns`, `/review` at 375 or 1280 px all land on `/setup` (setup code to do, vault key done, BuildBase to do), no page errors, no sideways scroll, requests only to the two Workers.
- Nothing deployed, no Cloudflare resource created or changed, no email sent, `CLF_ADMIN_TOKEN` not used, no setup code or secret read or written, nothing in `data/eval/` changed, no waiver applied.

### T-090 Responsive app shell and layout primitives

**Status:** done

Kind: frontend. Size: M. Features: F-015. Depends on: T-019, T-079.

The first task of the dashboard redesign the owner approved on 2026-11-21 (CR-114; the canvas at https://claude.ai/artifact/JZU1mgcZGiRkSzAj64rRzS, boards Responsive, Patterns and Review): one app in three shapes, with breakpoints at 834 and 1200 px. Every later redesign task builds on this shell and its layout pieces.

Steps:

1. Phone, under 834 px: a top bar (BuildBase's `WorkspaceSwitcher` as today, Search, Menu) and a bottom bar of five tabs (four main sections and More); Menu and More open one menu sheet from the bottom whose first item is "Pause all sending" (it pauses every running campaign through the existing pause route, after a confirmation), then every section, Connect an agent, Settings and the signed-in person's menu.
2. Tablet, 834 to 1199 px: a 72 px icon rail (workspace, sections, Connect an agent, Pause all sending, Settings, the person) with a short label under each icon; the page beside it.
3. Desktop, 1200 px and up: the 232 px navigation as today, with Connect an agent (outlined) and Pause all sending at its foot above Settings and the person.
4. Layout rules in the app's CSS (tokens only): page side padding 16, 24 and 40 px; page top 32 px (24 on a phone); page titles 24/32 below 834 px and 30/38 above; content at most 1200 px wide; 44 px touch targets for nav items, tabs and buttons on touch screens.
5. Layout pieces for the later tasks: a page header (title, one line why, actions at the right; actions full width under the title on a phone) and a page with help (a side column of at least 320 px on desktop, collapsible and remembered per browser; below 1200 px one "Help" row that opens a sheet).
6. New words load with the shell's own lazy chunk (the app's initial JS is near its 250 KB budget); nothing new is needed for the first paint.
7. Screenshots (D-024): the shell on several screens and the menu sheet, light and dark at 375, 834 and 1280 px, to `docs/screenshots/shell/`.

Creates: `apps/app/src/components/layout/viewport.ts`, `apps/app/src/components/layout/phone-bars.tsx`, `apps/app/src/components/layout/menu-sheet.tsx`, `apps/app/src/components/layout/pause-all.tsx`, `apps/app/src/components/layout/page-header.tsx`, `apps/app/src/components/layout/page-with-help.tsx`, `apps/app/src/components/layout/messages.json`, `apps/app/src/components/layout/messages.ts`, `apps/app/src/styles/shell.css`, `apps/app/test/shell.test.tsx`, `apps/app/e2e/shell.e2e.ts`, `apps/app/e2e/shell-shots.ts`, `docs/screenshots/shell/**`

May edit: `apps/app/src/components/layout/**`, `apps/app/src/styles/**`, `apps/app/src/config/nav.ts`, `apps/app/src/messages/en.json`, `apps/app/src/routes/$section.tsx`, `apps/app/test/**`, `apps/app/e2e/**`, `docs/plan/CHANGE-REQUESTS.md`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-21: built and tested in jsdom (scripted network, BuildBase's SDK stood in) and in Chromium against the real API Worker, the App Worker and the fake BuildBase with the demo seeded. Fake values only; no real service called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed. No API change.
- Step 1: `src/components/layout/viewport.ts` (`useViewport`: phone under 834 px, tablet under 1200 px, desktop, by matchMedia); `phone-bars.tsx` (top bar: BuildBase's `WorkspaceSwitcher`, Search, Menu; bottom bar: the entries marked `tab` in `src/config/nav.ts`, Inbox, Review, Campaigns, Results, then More); `menu-sheet.tsx` (one sheet from the bottom for Menu and More: Pause all sending first, every section, Connect an agent, Settings, the person's menu); `pause-all.tsx` (after a confirmation, lists every page of campaigns and pauses each running one with `POST /v1/campaigns/{id}/pause`; says how many, that nothing was sending, or what failed and what to do).
- Steps 2 and 3: `app-shell.tsx` draws the phone chrome or the side navigation and marks its shape (`data-shape`); `app-nav.tsx` gains Connect an agent (outlined, to `/settings/developers`, where the agent card is) and Pause all sending at its foot; on a tablet `src/styles/shell.css` draws it as a 72 px icon rail, each label shown on hover or focus and kept as the item's name; `app-header.tsx` keeps Search for tablet and desktop.
- Step 4: `src/styles/shell.css` (tokens only; unlayered, so the phone's titles win over the type tokens): page sides 40, 24 and 16 px, top 32 px (24 on a phone), content at most 1200 px (`--content-max`), titles 24/32 below 834 px, pills and small buttons 44 px on touch screens, the bottom bar's tabs 44 px or more with safe-area padding.
- Step 5: `page-header.tsx` (title, one line why, actions; full width under the title on a phone; the placeholder screen uses it) and `page-with-help.tsx` (desktop side column of at least 320 px, hidden or shown and remembered per page in this browser; below 1200 px one Help row that opens a sheet).
- Step 6: the shell's new words are in `src/components/layout/messages.json` (`st()`), loaded with the shell's lazy chunk; en.json unchanged. Initial JS 246 of 250 KB gzip (245.99 KB, was 245.7).
- Tests, unit (`apps/app/test/shell.test.tsx`, 12): `T-090 keeps the 232 px navigation, with Connect an agent and Pause all sending at its foot`, `T-090 Connect an agent is the current page on the developers screen, not Settings`, `T-090 Settings stays the current page on its other screens`, `T-090 draws the same navigation as an icon rail, every item still named`, `T-090 has a top bar and five bottom tabs instead of the side navigation`, `T-090 More and Menu open one menu sheet with Pause all sending first, then every section`, `T-090 after a confirmation, pauses every running campaign on every page, and no draft`, `T-090 Cancel changes nothing; with nothing running it says so`, `CL-UI-03 T-090 a refusal says what happened and what to do`, `T-090 the page header shows the title, one line why and the actions`, `T-090 on a desktop, help is a side column a person can hide, remembered`, `T-090 below 1200 px, help is one Help row that opens a sheet`. `test/setup.ts`'s matchMedia stand-in is writable so a test can set a width.
- Tests, browser (Chromium, `apps/app/e2e/shell.e2e.ts`, 10): `T-090 a desktop has the 232 px navigation, 40 px page sides and 30/38 titles`, `T-090 a tablet has the 72 px icon rail with a label on hover, and 24 px page sides`, `T-090 a phone has a top bar, five bottom tabs of 44 px or more, 16 px sides and 24/32 titles`, `CL-UI-05 CL-UI-06 T-090 the shell passes axe with no sideways scroll at {375,834,1280}px ({light,dark})` (inbox, campaigns, settings, and the phone's menu sheet), `T-090 pauses the demo's running campaign after a confirmation`. `e2e/app.e2e.ts` updated for the new shell (the phone's breakpoint is 834 px; the menu sheet is named "Menu"); no assertion weakened.
- `TURBO_FORCE=true pnpm verify` green (unit: core 99, config 262, ui 55, client 26, db 39, site 19, adapters 237, testing 109, app 240; Workers: api 1265, db 11, testing 3; budgets API 1152 of 3072 KB, app initial JS 246 of 250 KB gzip). `pnpm --filter @ce/app test:e2e` green (22 files, 127 tests).
- Step 7, screenshots (D-024; `apps/app/e2e/shell-shots.ts`, part of `pnpm screenshots` and runnable alone with `node e2e/shell-shots.ts`), light and dark: docs/screenshots/shell/ `inbox-`, `campaigns-` and `settings-` at 375, 834 and 1280 px (`inbox-375-light.png` ... `settings-1280-dark.png`), `menu-375-light.png`, `menu-375-dark.png` (the phone's menu sheet), `rail-label-834-light.png`, `rail-label-834-dark.png` (the rail's label on hover). Other screens' screenshots were not re-rendered and still show the old shell (CR-114).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers). 04 pass (answers typed by @ce/client). 05 pass (a pause that fails is told, never swallowed). 06 n/a (no server code).
- CL-ARCH: 01 pass (lint boundaries). 02 pass (only the task's files; the nav registry gains `tab`). 03 pass (nav registry and layout folder). 04 n/a. 05 n/a. 06 n/a. 07 n/a. 08 n/a.
- CL-TEST: 01 pass (every step named by T-090 tests). 02 pass (scripted network, fake BuildBase, local D1). 03 n/a. 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; selectors updated only).
- CL-UI: 01 pass (@ce/ui components and tokens; `shell.css`). 02 pass (no Letter or marker). 03 pass (sentence case; "Pause all" names its action; failures say what to do). 04 pass (pause-all's pending, done, nothing-running and failed states). 05 pass (axe clean in jsdom and Chromium at 375, 834 and 1280 px in both themes; 44 px targets; every rail and tab item named). 06 pass (no sideways scroll at 375, 834 and 1280 px; screenshots above). 07 pass with CR-114 (the shell's words in its own lazily loaded messages.json, as the deployment screen's, CR-107). 08 pass (data through @ce/client).
- CL-PERF: 01 pass (initial JS 246 of 250 KB gzip; the shell and its words load lazily). 02 n/a. 03 pass (campaigns listed page by page).
- Change requests: CR-114 (the plan change, with this task's judgment calls).

### T-091 First-run admin setup wizard

**Status:** done

Kind: fullstack. Size: L. Features: F-009, F-011, F-049. Depends on: T-090, T-087.

Replaces the `/setup` checklist with a step-by-step wizard for the self-hosting admin (CR-114; boards AdminWelcome, AdminSetupCode, AdminBuildBase, AdminWebhook, AdminDone and AdminPhone). It reuses the existing setup API routes and the deployment checks; no setup rule changes.

Steps:

1. Welcome: what setup does, the steps and about how long, what to have ready.
2. Setup code: where to find it (the API's logs, with the exact place in the Cloudflare dashboard) and the `SETUP_TOKEN` fallback.
3. Vault key: the vault check, with how to set MASTER_KEY as a secret (never a plain variable) when it fails.
4. Connect BuildBase: the exact console steps, the redirect URL to paste with a Copy button, and Test and save (the existing credential test before anything is saved).
5. First admin sign-in, as today.
6. Webhook: the URL and events to add in BuildBase, the signing secret, and live status (last delivery seen) including the workspace provisioning result.
7. Optional AI agents: the agent client, as the deployment screen saves it.
8. Done: a health check (the deployment checks) and next steps.
9. Progress kept between visits; works at 375, 834 and 1280 px.
10. Screenshots (D-024) of every step, light and dark at 375, 834 and 1280 px, to `docs/screenshots/setup/`.

Creates: `apps/app/src/routes/setup/wizard/**`, `apps/app/e2e/setup-wizard.e2e.ts`, `apps/app/e2e/setup-wizard-shots.ts`, `docs/screenshots/setup/**`

May edit: `apps/app/src/routes/setup/**`, `apps/app/src/routes/settings/deployment/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/test/**`, `apps/app/e2e/**`, `apps/api/src/platform/setup/**`, `apps/api/src/platform/deployment/**`, `apps/api/src/http/routes/setup/**`, `apps/api/openapi.json`, `packages/client/src/generated/**`, `docs/self-hosting/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-SEC, CL-UI.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] integration tested
- [x] e2e tested

Evidence:

- 2026-11-21: built and tested in jsdom (scripted network, BuildBase's SDK stood in), in the API's Workers tests on local D1, and in Chromium against the real API Worker, the App Worker and the fake BuildBase. Fake values only; no real service called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed.
- Steps 1 to 8: `/setup` now renders the wizard (`src/routes/setup/wizard/components/`, loaded with the setup page's own chunk): `welcome.tsx` (what setup does, the six steps, about 15 minutes, what to have open), `code-step.tsx` (the exact place in the Cloudflare dashboard, the log line, the terminal, the SETUP_TOKEN fallback; `POST /v1/setup/verify`), `vault-step.tsx` (the vault check the setup status carries; when it fails, how to set MASTER_KEY as a Secret, never a plain-text variable, and Check again), `buildbase-step.tsx` (the console steps, this app's own redirect URL with Copy, Test and save through `POST /v1/setup/buildbase`, refused fields marked by name, the app addresses as an optional disclosure), `admin-step.tsx` (sign-in from the browser that holds the code, or the code for someone signed in without it), `webhook-step.tsx` (the endpoint URL from the app's configuration with Copy, the five events, the signing secret through `PUT /v1/webhooks/buildbase/secret` with only its masked form shown, the existing workspaces through `POST /v1/provisioning/backfill`, and live status from the `webhook_secret` check), `agents-step.tsx` (the MCP address and the agent client, saved by Settings: deployment's own form), `done-page.tsx` (the vault, BuildBase, webhook, workspaces and MCP checks run as it opens and on Test all again, next steps, and the MASTER_KEY plain-text warning). `frame.tsx` draws the header, the steps, "Stuck?" help in `<details>`, and the footer with Back and one primary action. The old checklist's components were removed.
- Step 9: `steps.ts` works out what is done from the server (setup status, the admin's verify, `GET /v1/deployment`) and resumes at the first step not done; done steps show a check and open again; only a skipped optional AI agents step is remembered in the browser. Desktop (1200 px and up) has the side step list; tablet and phone a progress bar with the list under All steps and a sticky footer (`wizard.css`, tokens only).
- API change (CR-114, T-091 judgment call 1): the `webhook_secret` deployment check's details carry `lastDeliveryAt` once a verified BuildBase delivery has been handled (`apps/api/src/platform/deployment/checks.ts`); no route or schema change, openapi.json and the client unchanged.
- Words: `src/routes/setup/wizard/components/messages.json` (`wt()`), loaded with the setup page's chunk; en.json unchanged. Initial JS 246.03 KB gzip (was 245.99; the budget check rounds up to 247 of 250 KB).
- Tests, unit (`apps/app/test/setup-wizard.test.tsx`, 6; `setup-wizard-done.test.tsx`, 3): `T-091 welcome says what setup does, its six steps and what to have open, then starts at the setup code`, `T-091 resumes at the first step not done, from the server, and shows done steps as done and passable`, `T-091 the optional AI agents step can be skipped, remembered in this browser, and leads to the finished page`, `T-091 the BuildBase step gives this app's own redirect URL to copy`, `T-091 the webhook step saves the secret, sets up BuildBase's workspaces and says when BuildBase last reached us`, `T-091 below 1200 px the steps are a progress bar, with every step under All steps`, `T-091 the AI agents step saves the agent client as the deployment screen does, its secret never shown back`, `T-091 the finished page checks everything now and again on Test all again, lists next steps and the MASTER_KEY warning`, `CL-UI-05 T-091 the welcome, a step and the finished page have no axe violations`. `setup-screen.test.tsx` (AC-F009-2, AC-F009-3, AC-F009-4 x2) and `setup-checklist.test.tsx` (AC-F009-3 x3, AC-F008-4, AC-F007-4) walk the wizard now, assertions kept (the vault test also checks Check again); `app.test.tsx` and `screens.test.tsx` follow the new headings.
- Tests, Workers (`apps/api/src/platform/deployment/webhook-delivery.test.ts`, 1): `T-091 answers no last delivery until BuildBase's first verified delivery, then when the newest handled one was`.
- Tests, browser (Chromium, `apps/app/e2e/setup-wizard.e2e.ts`, 13): `CL-UI-05 CL-UI-06 T-091 the welcome and the setup code step pass axe with no sideways scroll at {375,834,1280}px ({light,dark})`, `T-091 a fresh instance is set up step by step, resumes where it was left, and ends on a passing health check` (the fake BuildBase's own delivery shows as the last event), `CL-UI-05 CL-UI-06 T-091 every step and the finished page pass axe with no sideways scroll and 44 px targets at {375,834,1280}px ({light,dark})`. `e2e/setup-flow.ts` walks the wizard; the e2e files that set up their own instance call it, and `app.e2e.ts` follows the wizard (selectors only; no assertion weakened).
- `TURBO_FORCE=true pnpm verify` green (unit: core 99, config 262, ui 55, client 26, db 39, site 19, adapters 237, testing 109, app 249; Workers: api 1266, db 11, testing 3; budgets API 1152 of 3072 KB, app initial JS 247 of 250 KB gzip). `pnpm --filter @ce/app test:e2e` green (23 files, 140 tests).
- Step 10, screenshots (D-024; `apps/app/e2e/setup-wizard-shots.ts`, part of `pnpm screenshots` and runnable alone with `node e2e/setup-wizard-shots.ts`), light and dark at 375, 834 and 1280 px, to docs/screenshots/setup/ (60): `welcome-`, `code-`, `vault-`, `buildbase-`, `admin-`, `claim-`, `webhook-`, `webhook-saved-`, `agents-` and `done-` (`welcome-375-light.png` ... `done-1280-dark.png`). The old checklist's images were removed.
- docs/self-hosting/README.md (step 6) and buildbase.md describe the wizard.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (lint, no disables). 03 pass (no policy numbers). 04 pass (answers parsed by @ce/client; the new detail is a read of our own table). 05 pass (every failed request is shown with its reference; a check that cannot run says so; nothing swallowed). 06 pass (no console; nothing new logged). 07 pass (every file under 300 lines; the wizard split into one module per step). 08 pass. 09 pass (no new dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass (the task's Creates and May edit files, docs/plan and docs/screenshots; seven other e2e files changed only to call `e2e/setup-flow.ts`, within `apps/app/e2e/**`). 03 pass (no registry change; route tree unchanged). 04 pass (no provider call). 05 pass (the last delivery is read through `forInstance()`). 06 n/a (nothing changes state). 07 n/a. 08 pass (no endpoint, field or event removed; one detail key added).
- CL-TEST: 01 pass (every step named by T-091 tests; the AC-F007-4, AC-F008-4 and AC-F009-* tests kept). 02 pass (scripted network, fake BuildBase, local D1). 03 n/a (no adapter). 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; selectors updated where the UI changed).
- CL-SEC: 01 pass (no route added; the check keeps `instance_settings.read`, saving the secret and the backfill keep their recent sign-in). 02 pass (secrets are password fields, cleared after saving, only masked forms shown; the e2e checks no secret is on the page; the setup code stays in page memory). 03 pass (the receiver is unchanged; refused deliveries leave no mark and do not count as seen, Workers test). 04 pass (API messages rendered as text). 05 n/a. 06 pass (only links to Cloudflare, BuildBase and the project's guide; no outside call).
- CL-UI: 01 pass (@ce/ui components and tokens; `wizard.css`). 02 pass (no Letter or marker). 03 pass (sentence case; each failure says what happened and what to do). 04 pass (loading, waiting, saved, failed and done states, unit tested). 05 pass (axe clean in jsdom and in Chromium at 375, 834 and 1280 px in both themes; every visible control 44 px or taller, checked in Chromium). 06 pass (no sideways scroll; screenshots above). 07 pass with CR-114 (the wizard's words in its own lazily loaded messages.json). 08 pass (data through @ce/client).
- Change requests: CR-114 (T-091's judgment calls).

### T-092 Home getting started, guide panel and agent prompt

**Status:** done

Kind: frontend. Size: M. Features: F-015, F-049. Depends on: T-090, T-089.

A Home screen that gets a new workspace ready to send, and the help pieces every screen reuses (CR-114; boards Main, MobileHome and Patterns).

Steps:

1. Home (`/`, first in the navigation and the phone's first tab): the getting-started checklist (mailbox, sending domain, offer, persona, sequence, companies, campaign) with progress from existing reads, a next-step card, the agent card with the MCP address, and a guides list; "Pause all sending" on Home while anything is sending.
2. A reusable guide panel (what this is, why it matters, three short steps, a link to the full guide), collapsible and remembered, in the page-with-help pattern of T-090.
3. A reusable "Do it with your agent" prompt (the exact prompt with Copy; sending actions stay a person's click) and empty states that offer both ways.
4. Screenshots (D-024), light and dark at 375, 834 and 1280 px, to `docs/screenshots/home/`.

Creates: `apps/app/src/routes/home/**`, `apps/app/src/components/guide/**`, `apps/app/e2e/home.e2e.ts`, `apps/app/e2e/home-shots.ts`, `docs/screenshots/home/**`

May edit: `apps/app/src/routes/index.tsx`, `apps/app/src/config/nav.ts`, `apps/app/src/config/public-paths.ts`, `apps/app/src/components/layout/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/src/messages/en.json`, `apps/app/test/**`, `apps/app/e2e/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-21: built and tested in jsdom (scripted network, BuildBase's SDK stood in) and in Chromium against the real API Worker, the App Worker and the fake BuildBase, fresh and with the demo seeded. Fake values only; no real service called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed. No API change (openapi.json and the client unchanged).
- Step 1: `/` is Home (`src/routes/index.tsx` renders `src/routes/home/components/home-screen.tsx`, its own lazy chunk); `src/routes/home/index.tsx` sends `/home` to `/` and `HOME_SECTION` is `home`; `src/config/nav.ts` puts Home first (`to: "/"`, matched exactly in `app-nav.tsx` and `phone-bars.tsx`) and on the phone's first tab (Results moves to the menu sheet). `routes/home/queries.ts` reads mailboxes, sending domains, offers, personas, sequences, companies and every page of campaigns, and the MCP connection; `components/steps.ts` works out the seven steps from those answers (done, waiting, could not check with the reason), the next step and whether anything is sending. `next-step.tsx` (the next step: its button and the agent prompt, or Where to go next once all is done), `checklist.tsx` (progress bar, "N of 7 done", each step with what the workspace has and a button; on a phone the steps after the next fold under "N more steps"), `agent-card.tsx` (MCP address with Copy, Ready or Not ready, what an agent does and that it never sends, launches or approves, Connect an agent, What can it do?), `guides.tsx` (How sending works and the guides list). Pause all sending sits in Home's header while a campaign is active (`PauseAllButton`'s new `inPage`).
- Step 2: `src/components/guide/guide-panel.tsx`: what this is, why it matters, three steps, a link to the full guide; Hide and Show, remembered per guide in this browser (`ce-guide-<id>`); Home puts it in the page-with-help column (desktop) or the Help sheet (below 1200 px).
- Step 3: `src/components/guide/agent-prompt.tsx` (the exact prompt with Copy prompt, and that an agent never sends, launches or approves) and `two-ways.tsx` (an empty state with the action here and the prompt; Home's next step uses it); Set up with your agent opens a sheet with the whole-setup prompt. Every prompt (`routes/home/components/messages.json`) is checked against the API's MCP tool names.
- Words: Home's in `src/routes/home/components/messages.json` (`ht()`), the guide pieces' in `src/components/guide/messages.json` (`gt()`), both lazily loaded; en.json gains only `nav.home`. Initial JS 246.16 KB gzip (was 246.03), 247 of 250 KB as the budget rounds.
- Tests, unit (`apps/app/test/home.test.tsx`, 9; `home-agent.test.tsx`, 4; `guide.test.tsx`, 3): `CL-UI-04 T-092 Home says it is checking until every read has answered`, `T-092 Home opens at /, first in the navigation, and /home opens it too`, `T-092 a new workspace has 0 of 7 done; the next step is a mailbox, here or with the agent's prompt`, `T-092 each step comes from the server: done with what is there, waiting, and the next one`, `T-092 a read that fails leaves its step unchecked with the reason; the others still show`, `T-092 every step done: ready to send, with the inbox and Review, and Pause all sending while a campaign on any page sends`, `T-092 no Pause all sending on Home while nothing sends`, `CL-UI-05 T-092 Home has no axe violations on a desktop`, `T-092 the agent card gives the MCP address to copy and says whether agent sign-in is ready`, `T-092 the agent card says when agent sign-in is not ready`, `T-092 Set up with your agent gives the exact prompt with Copy, and an agent never sends, launches or approves`, `T-092 Home is the first tab; the steps after the next fold away; Connect an agent is a row and help one Help row`, `T-092 the guide panel says what, why and three steps, links the full guide, and folding it is remembered`, `T-092 an empty state offers both ways: the action here and the agent's prompt with Copy`, `T-092 every agent prompt asks only for what the API's MCP tools do, and never to send, launch or approve`. `app.test.tsx` (AC-F015-5: Home, then the design's seven), `shell.test.tsx` (tabs, rail, menu) and `setup-wizard-done.test.tsx` (the link opens `/home`) follow the new navigation, assertions kept.
- Tests, browser (Chromium, `apps/app/e2e/home.e2e.ts`, 9): `T-092 a fresh workspace has 0 of 7 done, and the next step opens the mailbox screen`, `T-092 the navigation's Home and /home both open Home at /`, `T-092 with the demo seeded, each step is worked out from the server, and Pause all sending shows while a campaign sends`, `CL-UI-05 CL-UI-06 T-092 Home, its help and Set up with your agent pass axe with no sideways scroll and 44 px targets at {375,834,1280}px ({light,dark})`. `app.e2e.ts` and `shell.e2e.ts` follow the new navigation (Home first; Home's tab), no assertion weakened.
- `TURBO_FORCE=true pnpm verify`: format, typecheck, unit (core 99, config 263, ui 55, client 26, db 39, site 19, adapters 237, testing 109, app 270), Workers (api 1265, db 11, testing 3) and budgets (API 1184 of 3072 KB, app initial JS 247 of 250 KB) green; lint green with no findings when run with a 6144 MB heap: `pnpm lint`'s fixed 4096 MB heap runs out of memory on this machine at `ad28277` without this task's changes too (CR-114, T-092 call 14). `pnpm --filter @ce/app test:e2e` green (25 files, 150 tests, 1265 s).
- Step 4, screenshots (D-024; `apps/app/e2e/home-shots.ts`, part of `pnpm screenshots` and runnable alone with `node e2e/home-shots.ts`), light and dark, to docs/screenshots/home/ (24): `start-` and `with-agent-` at 375, 834 and 1280 px, `help-` at 375 and 834, `start-steps-375-` (every step unfolded), `demo-` at 375, 834 and 1280 px (the demo seeded: 6 of 7 done, the sending domain waiting, Pause all sending).
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (no findings, no disables; see the heap note above). 03 pass (no policy numbers). 04 pass (answers typed by @ce/client). 05 pass (a read that fails is shown with its reason, never counted done). 06 pass (no console). 07 pass (every file under 300 lines). 08 pass. 09 pass (no new dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass (the task's Creates and May edit files, plus `apps/app/test/**`, `apps/app/e2e/**`, docs/plan and docs/screenshots). 03 pass (nav registry entry; layout's `PauseAllButton` gains an optional prop). 04 n/a. 05 n/a. 06 n/a (nothing changes state; Pause all sending is T-090's). 07 n/a. 08 pass (no API change).
- CL-TEST: 01 pass (every step named by T-092 tests; AC-F015-5 kept). 02 pass (scripted network, fake BuildBase, local D1). 03 n/a. 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; navigation expectations updated for Home).
- CL-UI: 01 pass (@ce/ui components and tokens; `home.css`, `guide.css`). 02 pass (no Letter or marker). 03 pass (sentence case; buttons name their action; a failed read says what happened). 04 pass (checking, empty, partly done, waiting, could not check and ready states, unit tested). 05 pass (axe clean in jsdom and in Chromium at 375, 834 and 1280 px in both themes; every visible control on Home and in its sheets 44 px or taller, checked in Chromium). 06 pass (no sideways scroll; screenshots above). 07 pass with CR-114 (words in lazily loaded messages.json files). 08 pass (data through @ce/client; campaigns paged through its client).
- CL-PERF: 01 pass (initial JS 247 of 250 KB as rounded). 02 n/a. 03 pass (lists read page by page; the first page of the other lists is enough to know a step is done).
- Change requests: CR-114 (T-092's judgment calls).

### T-093 Wizards: new campaign and connect a mailbox

**Status:** done

Kind: frontend. Size: L. Features: F-042, F-018. Depends on: T-090, T-092.

The wizard pattern and the two wizards built with it (CR-114; boards Patterns, CampaignWizard, MailboxWizard, TabletWizard and MobileWizard).

Steps:

1. A wizard pattern: numbered steps with words (on a phone "Step 2 of 5 · Persona" with a progress bar), one question per step with choices as large cards, Back, Save draft and Continue in a footer that sticks to the bottom on a phone, progress saved after every step, done steps reopenable, a last review step before the primary action.
2. New campaign: offer, persona, sequence, mailboxes and companies, then review and launch (launching stays a person's click); a draft an agent made opens at its first unfinished step.
3. Connect a mailbox: provider, then the provider's sign-in or the SMTP and IMAP form, with the copyable sign-in link for Google and Microsoft.
4. Screenshots (D-024), light and dark at 375, 834 and 1280 px, to `docs/screenshots/campaign-wizard/` and `docs/screenshots/mailbox-connect/`.

Creates: `apps/app/src/components/wizard/**`, `apps/app/src/routes/campaigns/new/**`, `apps/app/e2e/wizards.e2e.ts`, `apps/app/e2e/wizards-shots.ts`, `docs/screenshots/campaign-wizard/**`

May edit: `apps/app/src/routes/campaigns/**`, `apps/app/src/routes/mailboxes/connect/**`, `apps/app/src/route-tree.gen.ts`, `apps/app/src/messages/en.json`, `apps/app/test/**`, `apps/app/e2e/**`, `docs/screenshots/mailbox-connect/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [x] implemented
- [x] unit tested
- [x] checklist passed
- [x] e2e tested

Evidence:

- 2026-11-21: built and tested in jsdom (scripted network whose fake keeps the draft as the API would; BuildBase's SDK stood in) and in Chromium against the real API Worker, the App Worker and the fake BuildBase, fresh and with the demo seeded. Fake values only; no real service called, no email sent, CLF_ADMIN_TOKEN not used, no Cloudflare resource created or changed. No API change (openapi.json and the client unchanged).
- Step 1, the pattern (`src/components/wizard/`): `wizard-frame.tsx` (`WizardFrame`: head with Close, the wizard's name and where it is saved, "Let my agent fill this in" on a desktop or Help below 1200 px; `WizardQuestion`: "Step 2 of 6", one question as the page's h1, why, its choices and the footer; `WizardFooter`: Back, Save and finish later, the one primary action), `step-nav.tsx` (numbered steps with words across the top on a desktop; "Step 2 of 6 · Persona" with a progress bar and All steps below 1200 px; done steps show a check and open again, steps not reached cannot be opened), `choice-cards.tsx` (choices as large radio or checkbox cards, the whole card the target), `steps.ts` (resume at the first step not done; a step opens once the ones before it are done or optional), `wizard.css` (tokens only; the footer sticks to the bottom below 1200 px, above the phone's tab bar; links, inputs and radio labels 44 px), `messages.json` (`zt()`).
- Step 2, new campaign (`/campaigns/new`, `src/routes/campaigns/new/`): offer, persona (those written for the offer), sequence and name (the draft is saved here, `POST /v1/campaigns`; a sequence another campaign runs cannot be picked), mailboxes and the footer (`PUT /v1/campaigns/{id}`), companies (the workspace's, with import and find; optional), then Review and launch: the draft as the server has it with Change for each part, its launch checks, and Launch campaign, off until every check passes and asking first. Progress: the offer and persona picked before the draft are in the address; then `?draft=<id>` and every step is worked out from the server, so a reload, another device or an agent's draft opens at the first step not done; a draft's own screen has "Continue setting up". Each step has the guide panel (what, why, three steps) and the agent's prompt; empty steps offer both ways (`TwoWays`).
- Step 3, connect a mailbox (`/mailboxes/connect`, `src/routes/mailboxes/connect/components/`): provider (Google, Microsoft, SMTP and IMAP, each saying why when it cannot be used; the mailboxes connected so far with Remove), sign-in (who sees its mail, the provider app, "In this browser" with Connect with Google or Microsoft, "In another browser" with the copyable one-time sign-in link, which waits and moves on once the new mailbox is listed: on return to the tab or Check now), or the SMTP and IMAP form, then Sending limits (the connected mailbox and its ramp from RAMP_START_PER_DAY, RAMP_STEP_PER_DAY and DAILY_CAP_WARMED, with next steps). The OAuth callback's `connected` or `problem` opens the right step.
- Words: `src/components/wizard/messages.json`, `src/routes/campaigns/new/components/messages.json` (`ct()`), `src/routes/mailboxes/connect/components/messages.json` (`mt()`), all lazily loaded; en.json gains `campaigns.continueSetup` and loses eleven keys only the old form and rows used. Initial JS 246.34 KB gzip (was 246.16), 247 of 250 KB as the budget rounds.
- Tests, unit (`apps/app/test/campaign-wizard.test.tsx`, 7; `mailbox-wizard.test.tsx`, 5; `wizard.test.tsx`, 3): `T-093 offer, persona and sequence save the draft, and it resumes from the server at its first step not done`, `AC-F042-1 T-093 the mailboxes and footer are saved to the draft; the review lists everything and launches after a confirmation`, `AC-F042-1 T-093 Launch stays off while a launch check fails, and the review says what to fix`, `T-093 an agent's draft opens at its first unfinished step; done steps open again, Change goes back to one`, `T-093 the draft's own screen continues it in the wizard`, `T-093 below 1200 px the steps are a progress bar with every step under All steps, and help opens from Help`, `T-093 with nothing to pick yet, a step offers both ways: the screen here and the agent's prompt`, `CL-UI-05 T-093 has three steps: provider, sign-in and sending limits, each without axe violations`, `T-093 the provider's return opens the last step: the mailbox the server saved and how its sending ramps up`, `AC-F018-1 T-093 a copied sign-in link waits, and the page moves on once the new mailbox is listed`, `T-093 Other ways switches provider, and the guide says SMTP passwords are typed here only`, `T-093 below 834 px the steps are a progress bar and the footer holds Back and the primary action`, `T-093 resumes at the first step not done, and the last when all are`, `T-093 a step opens once every step before it is done or optional; done steps open again`, `T-093 every wizard prompt asks only for what the API's MCP tools do, and never to send, launch or approve`. `campaigns.test.tsx` (AC-F042-1 new campaign) and `mailbox-connect.test.tsx` (AC-F017-3, AC-F018-1 to AC-F018-4, CL-UI-04) walk the wizards, assertions kept.
- Tests, browser (Chromium, `apps/app/e2e/wizards.e2e.ts`, 10): `AC-F018-1 T-093 a copied sign-in link waits for the mailbox, and signing in here comes back to the last step` (a Google app added in Settings; the real start route's PKCE link; the demo seeded stands in for the owner signing in elsewhere; the provider page stood in by the callback's redirect), `AC-F018-3 T-093 the SMTP and IMAP form says what the API refused, and saves nothing`, `AC-F042-1 T-093 a draft is made step by step, resumes from the server after a reload, and launching waits for a person`, `T-093 a done step opens again and keeps what the draft has`, `CL-UI-05 CL-UI-06 T-093 every step of both wizards passes axe with no sideways scroll and 44 px targets at {375,834,1280}px ({light,dark})`. `campaigns.e2e.ts` (AC-F042-2 makes its draft in the wizard), `mailbox-connect.e2e.ts` and `campaigns-shots.ts` follow the wizards; no assertion weakened.
- `TURBO_FORCE=true pnpm verify` green: format, lint (no findings; the root script's 6144 MB heap), typecheck, unit (core 99, config 263, ui 55, client 26, db 39, site 19, adapters 237, testing 109, app 285), Workers (api 1265, db 11, testing 3), budgets (API 1184 of 3072 KB, app initial JS 247 of 250 KB). `pnpm --filter @ce/app test:e2e` green (26 files, 160 tests, 1374 s).
- Step 4, screenshots (D-024; `apps/app/e2e/wizards-shots.ts`, part of `pnpm screenshots` and runnable alone with `node e2e/wizards-shots.ts`), light and dark: docs/screenshots/campaign-wizard/ (42) `offer-`, `persona-`, `sequence-`, `mailboxes-`, `companies-`, `review-` at 375, 834 and 1280 px, `help-` at 375 and 834, `all-steps-375-`; docs/screenshots/mailbox-connect/ (34; the old 12 removed) `provider-`, `signin-`, `signin-link-`, `smtp-`, `ready-` at 375, 834 and 1280 px, `help-` at 375 and 834.
- CL-CODE: 01 pass (typecheck; no `any`, no non-null assertions). 02 pass (no findings, no disables). 03 pass (no policy numbers; the ramp and cap come from @ce/core/constants). 04 pass (answers typed by @ce/client; the search is parsed with zod). 05 pass (every failed request shown with its reference). 06 pass (no console). 07 pass (every file under 300 lines). 08 pass. 09 pass (no new dependency).
- CL-ARCH: 01 pass (lint boundaries). 02 pass (the task's Creates and May edit files, plus `apps/app/test/**`, `apps/app/e2e/**`, docs/plan and docs/screenshots; the route tree is unchanged). 03 pass (no registry change). 04 n/a. 05 n/a. 06 pass (launching stays a person's click after a confirmation; nothing else sends). 07 n/a. 08 pass (no API change).
- CL-TEST: 01 pass (every step named by T-093 tests; the AC-F017-3, AC-F018-* and AC-F042-1 tests kept). 02 pass (scripted network, fake BuildBase, local D1; no provider reached). 03 n/a. 04 pass (verify's coverage thresholds). 05 pass (nothing skipped or weakened; selectors and flows updated where the UI changed).
- CL-UI: 01 pass (@ce/ui components and tokens; `wizard.css`). 02 pass (no Letter or marker). 03 pass (sentence case; buttons name their action; failures say what happened and what to do). 04 pass (loading, empty, failed, waiting, saved, connected and launched states, unit tested). 05 pass (axe clean in jsdom and in Chromium at 375, 834 and 1280 px in both themes; 44 px targets checked in Chromium). 06 pass (no sideways scroll; screenshots above). 07 pass with CR-114 (words in lazily loaded messages.json files). 08 pass (data through @ce/client).
- CL-PERF: 01 pass (initial JS 247 of 250 KB as rounded; both wizards load lazily). 02 n/a. 03 pass (lists read a page at a time; no unbounded loops).
- Change requests: CR-114 (T-093's judgment calls).

### T-094 Responsive inbox and campaigns

**Status:** in progress

Kind: frontend. Size: M. Features: F-028, F-030, F-042. Depends on: T-090, T-092.

The inbox and the campaigns list in the three shapes (CR-114; boards Inbox, TabletInbox, MobileInbox, MobileThread, Campaigns and MobileCampaigns).

Steps:

1. Inbox: on a phone the list and the thread are separate screens and the thread has a sticky approve bar; on a tablet two panes with the context in a side sheet; on a desktop three panes. Filter pills 44 px tall on touch screens, scrolling sideways in one row.
2. Campaigns: stacked rows on a phone (name, status chip, one action), key columns on a tablet, every column on a desktop; the empty state offers both ways (the button and the agent prompt).
3. Row actions always visible on touch screens, behind one "More" button.
4. Screenshots (D-024), light and dark at 375, 834 and 1280 px, to `docs/screenshots/inbox/` and `docs/screenshots/campaigns/`.

Creates: `apps/app/e2e/responsive.e2e.ts`

May edit: `apps/app/src/routes/inbox/**`, `apps/app/src/routes/campaigns/**`, `apps/app/src/messages/en.json`, `apps/app/test/**`, `apps/app/e2e/**`, `docs/screenshots/inbox/**`, `docs/screenshots/campaigns/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [ ] implemented
- [ ] unit tested
- [ ] checklist passed
- [ ] e2e tested

Evidence:

### T-095 Restyle agent, deployment and settings screens

**Status:** todo

Kind: frontend. Size: M. Features: F-015, F-049, F-009. Depends on: T-090, T-092, T-087, T-089.

Connect an agent, Deployment and the remaining settings screens in the new layout and responsive rules (CR-114; boards ConnectAgent, MobileAgent and Deployment).

Steps:

1. Every settings screen uses the page header and, where it has help, the page with help; forms are one column below 834 px; tables become stacked rows below 834 px.
2. Connect an agent: the MCP address with Copy as an icon button beside it (long values truncated in the middle, copied whole), the client steps, what an agent can and cannot do.
3. Deployment: each section in the new layout with its Test button; Test all at the top.
4. Screenshots (D-024), light and dark at 375, 834 and 1280 px, of each screen it changes, to its folder under `docs/screenshots/`.

Creates: `apps/app/e2e/settings-layout.e2e.ts`

May edit: `apps/app/src/routes/settings/**`, `apps/app/src/messages/en.json`, `apps/app/test/**`, `apps/app/e2e/**`, `docs/screenshots/**`

Checklists: CL-CODE, CL-ARCH, CL-TEST, CL-UI, CL-PERF.

Done when:

- [ ] implemented
- [ ] unit tested
- [ ] checklist passed
- [ ] e2e tested

Evidence:
