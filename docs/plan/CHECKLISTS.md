# Checklists

Each task names the checklists it must pass. Walk every item and note the result in the task's evidence.

## CL-CODE Coding guidelines

Applies to: every code task.

- [ ] `CL-CODE-01` TypeScript strict passes; no `any`, no non-null assertions without a comment naming why. *How:* auto: pnpm typecheck
- [ ] `CL-CODE-02` Lint passes with no new disables; any disable names the decision id that allows it. *How:* auto: pnpm lint
- [ ] `CL-CODE-03` Every policy number comes from @ce/core/constants; no literal caps, delays, thresholds or limits. *How:* auto: pnpm lint (no-magic-policy rule) + review
- [ ] `CL-CODE-04` Every boundary (HTTP body, query, queue message, webhook, adapter response, model output) is parsed with zod. *How:* review
- [ ] `CL-CODE-05` Errors are AppError with kind and stable code; no thrown strings; no swallowed errors. *How:* review
- [ ] `CL-CODE-06` Logging uses the core logger only; no console.*; no secrets, tokens, bodies or unmasked emails in logs. *How:* auto: pnpm lint + review
- [ ] `CL-CODE-07` Files under FILE_MAX_LINES lines; one component or module per file; kebab-case file names. *How:* auto: pnpm lint
- [ ] `CL-CODE-08` No TODO without a task id; no commented-out code. *How:* auto: pnpm lint
- [ ] `CL-CODE-09` No new runtime dependency unless docs/plan/DECISIONS.md records it. *How:* review against DECISIONS.md

## CL-ARCH Architecture patterns

Applies to: every code task.

- [ ] `CL-ARCH-01` Imports respect the package graph in docs/ARCHITECTURE.md. *How:* auto: pnpm lint (boundaries)
- [ ] `CL-ARCH-02` New code lives in its own feature folder; existing files edited only if listed in may_modify or always_allowed. *How:* review the diff against the task's file lists
- [ ] `CL-ARCH-03` The feature is wired in through registries, not by editing other features. *How:* review
- [ ] `CL-ARCH-04` Provider SDKs and HTTP APIs are called only from packages/adapters. *How:* auto: pnpm lint
- [ ] `CL-ARCH-05` D1 is reached only through packages/db scoped repositories; every query is workspace-scoped. *How:* auto: pnpm lint + integration test
- [ ] `CL-ARCH-06` State changes that others react to emit an event in the same batch; handlers never call each other. *How:* review
- [ ] `CL-ARCH-07` Per-mailbox work goes through MailboxCoordinator; long waits use Workflows, not timers in handlers. *How:* review
- [ ] `CL-ARCH-08` The API only grows: no removed or renamed endpoints, fields or events. *How:* auto: openapi diff + catalog diff

## CL-DATA Data and migrations

Applies to: tasks that add tables.

- [ ] `CL-DATA-01` New migration file only; no existing migration changed. *How:* auto: pnpm verify migration guard
- [ ] `CL-DATA-02` Every workspace table has workspace_id, created_at, updated_at and an index starting with workspace_id. *How:* review
- [ ] `CL-DATA-03` Every query used by a list view has a supporting index; no full-table scans in hot paths. *How:* review with EXPLAIN QUERY PLAN
- [ ] `CL-DATA-04` Ids use registered prefixes from @ce/core/ids. *How:* review
- [ ] `CL-DATA-05` Large content goes to R2 with the documented key layout, never into D1 rows. *How:* review

## CL-EVENT Events

Applies to: tasks that add or consume events.

- [ ] `CL-EVENT-01` Every new event type is registered in the catalog with a version and zod schema. *How:* unit test
- [ ] `CL-EVENT-02` Names follow noun.past_tense_verb; payloads carry ids, not content. *How:* review
- [ ] `CL-EVENT-03` Handlers are idempotent through processed_events and declare their failure kinds. *How:* integration test with redelivery
- [ ] `CL-EVENT-04` Correlation and causation ids are passed through. *How:* integration test
- [ ] `CL-EVENT-05` Changing a payload means a new version; old versions still handled. *How:* review

## CL-SEC Security and privacy

Applies to: backend and full-stack tasks.

- [ ] `CL-SEC-01` Every route declares its permission; sensitive routes require a recent sign-in. *How:* auto: route registry test
- [ ] `CL-SEC-02` Secrets only in the vault; nothing secret in code, config, logs, tests or snapshots. *How:* auto: secret scan + review
- [ ] `CL-SEC-03` Every inbound webhook is verified before parsing; replays rejected. *How:* integration test
- [ ] `CL-SEC-04` Untrusted content (prospect pages, emails, model output) is never executed, never trusted as instructions, and escaped when rendered. *How:* review
- [ ] `CL-SEC-05` Personal mail outside outreach is never stored; private mailbox content follows visibility rules. *How:* integration test
- [ ] `CL-SEC-06` Outside calls only to allowed services listed in AGENTS.md. *How:* auto: egress allowlist test + review

## CL-AI AI usage

Applies to: tasks that call models.

- [ ] `CL-AI-01` Models are reached only through ModelProvider and the resolution order. *How:* auto: pnpm lint
- [ ] `CL-AI-02` Prompts live in versioned files beside the feature; prompt version is recorded on every call. *How:* review
- [ ] `CL-AI-03` Every structured output is validated; invalid output is retried once, then surfaced as a failure. *How:* unit test
- [ ] `CL-AI-04` Untrusted text is passed as quoted data with no tool access. *How:* review
- [ ] `CL-AI-05` An evaluation set with an accuracy floor runs in `pnpm verify` for classifiers and checkers. *How:* auto: pnpm test:eval
- [ ] `CL-AI-06` Usage (tokens, latency, profile, estimated cost) is recorded and spend caps respected. *How:* integration test

## CL-UI Design and UX

Applies to: frontend and full-stack tasks.

- [ ] `CL-UI-01` Only @ce/ui components and tokens; no raw colours, font sizes, spacing or shadows. *How:* auto: pnpm lint (design tokens rule)
- [ ] `CL-UI-02` Letter typography only for text a prospect writes or reads; the marker only for evidence quotes. *How:* review
- [ ] `CL-UI-03` Sentence case; buttons name their action; problems say what happened and how to fix it. *How:* review
- [ ] `CL-UI-04` Loading, empty and error states exist for every data view. *How:* e2e or component test
- [ ] `CL-UI-05` Keyboard reachable with visible focus; targets at least 44px; labels on every control; passes axe. *How:* auto: axe in tests
- [ ] `CL-UI-06` Works at 375px width and in light and dark themes. *How:* e2e screenshots
- [ ] `CL-UI-07` All strings in messages/en.json. *How:* auto: pnpm lint (no-literal-strings in JSX)
- [ ] `CL-UI-08` Data only through @ce/client hooks; no fetch in components. *How:* auto: pnpm lint

## CL-TEST Testing

Applies to: every code task.

- [ ] `CL-TEST-01` Each acceptance criterion covered has a test named with its AC id. *How:* search the tests for each criterion id
- [ ] `CL-TEST-02` Tests use fakes from @ce/testing; no real provider calls; deterministic (fake clock and ids where needed). *How:* review
- [ ] `CL-TEST-03` New adapters pass the shared contract suite. *How:* auto: pnpm test
- [ ] `CL-TEST-04` Coverage for packages/core at least 90% lines; feature folders at least 80%. *How:* auto: pnpm test --coverage
- [ ] `CL-TEST-05` No skipped or weakened tests. *How:* auto: pnpm lint (no-skip) + review

## CL-PERF Performance

Applies to: tasks touching hot paths or bundles.

- [ ] `CL-PERF-01` API bundle under API_BUNDLE_MAX_KB compressed; app initial JS under APP_INITIAL_JS_MAX_KB gzip. *How:* auto: pnpm budget
- [ ] `CL-PERF-02` Inbox list p95 under INBOX_LIST_P95_MS on the seeded dataset. *How:* auto: pnpm bench:inbox
- [ ] `CL-PERF-03` Lists are paginated; no unbounded queries or loops over provider APIs. *How:* review

## CL-DOCS Documentation

Applies to: docs tasks and tasks with docs_required.

- [ ] `CL-DOCS-01` Docs updated in docs/ and readable without the code open. *How:* review
- [ ] `CL-DOCS-02` Commands in docs run as written on a clean checkout. *How:* manual run
- [ ] `CL-DOCS-03` CHANGELOG.md has an entry for user-visible changes. *How:* review

## CL-GATE Phase gate

Applies to: gate tasks.

- [ ] `CL-GATE-01` Every task in the phase is done; no open change requests marked blocking. *How:* check TASKS.md
- [ ] `CL-GATE-02` pnpm verify, Workers tests and e2e pass on main. *How:* the Cloudflare build
- [ ] `CL-GATE-03` Dead letters empty after the demo run; no errors in logs during the demo. *How:* manual check in event explorer
- [ ] `CL-GATE-04` Demo notes in docs/gates/ let a person repeat the demo. *How:* review
- [ ] `CL-GATE-05` Security and UI checklists passed for every task in the phase. *How:* check TASKS.md
