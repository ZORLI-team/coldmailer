# Architecture and patterns

Every task follows these patterns. If a task seems to need a different one, file a change request.

## Runtime

| Piece       | What it is                                                                                                                    | Where it runs                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `apps/app`  | Vite + React single-page app, built to static HTML, JS and CSS                                                                | Workers static assets in SPA mode on `app.<domain>`; can be served from any host on the same registrable domain |
| `apps/api`  | One Hono Worker: REST API, sign-in handlers, webhooks, tracking hosts, MCP, queue consumers, Workflows, Durable Objects, cron | Cloudflare Workers on `api.<domain>`, plus customer tracking hostnames through Cloudflare for SaaS              |
| `apps/site` | Landing page and legal pages (Astro), static                                                                                  | Cloudflare Pages on `<domain>`                                                                                  |

The app and the API must share a registrable domain, because the session is an HttpOnly cookie set by the API. Staging uses `<STAGING_APP_WORKER>.<subdomain>.workers.dev` and `<STAGING_API_WORKER>.<subdomain>.workers.dev`, which count as one site because `workers.dev` is a public suffix; official domains replace them later (docs/DOMAINS.md). The app reads `/config.json` at startup (API base URL, BuildBase org id and client id), so one build works for every deployment.

## Monorepo layout and import rules

```text
apps/app        imports: @ce/ui, @ce/client, @ce/brand, @ce/core (types, and values from constants, deployment, time, permissions, app-routes, id-patterns and kinds only), @buildbase/sdk/react
apps/api        imports: @ce/core, @ce/db, @ce/adapters, @ce/brand, @ce/ui/token-values (generated token values only), @buildbase/sdk (root entry), @buildbase/sdk/server, @buildbase/sdk/mcp
apps/site       imports: @ce/ui, @ce/brand
packages/core       domain logic, constants, errors, ids, event catalog, zod schemas, interfaces. Imports nothing internal.
packages/db         Drizzle schema, migrations, scoped repository. Imports @ce/core.
packages/adapters   mail and scheduling adapters. Imports @ce/core, @ce/brand. The only place provider SDKs or HTTP APIs are called.
packages/ui         tokens, fonts, React components. Imports @ce/brand.
packages/brand      the brand: product name, wordmark, description, links, machine name, logo (CR-120). Imports nothing internal.
packages/client     typed API client generated from the OpenAPI file, plus React Query hooks. Imports @ce/core types.
packages/testing    fakes (BuildBase, Gmail, SMTP, IMAP), fixtures, seed. Dev only.
packages/config     tsconfig, eslint, tailwind presets.
```

Lint enforces these edges. `apps/app` never imports `@ce/db` or `@ce/adapters`; nothing imports from `apps/*`.

## Extension points (registries)

Forward development means a feature plugs in by adding a folder and one line in a registry:

| Registry           | File                                         | Add                                                            |
| ------------------ | -------------------------------------------- | -------------------------------------------------------------- |
| HTTP routes        | `apps/api/src/http/routes/index.ts`          | `register(app, "/v1/<feature>", featureRoutes)`                |
| Event handlers     | `apps/api/src/events/handlers/index.ts`      | `on("<event.type>", handler)`                                  |
| Event catalog      | `packages/core/src/events/catalog.ts`        | `defineEvent("<type>", 1, schema)`                             |
| Queues             | `apps/api/src/events/queues.ts`              | Topic to queue binding map                                     |
| Workflows          | `apps/api/src/index.ts`                      | `export { <Name>Workflow }` plus a binding in `wrangler.jsonc` |
| Durable Objects    | `apps/api/src/index.ts`                      | `export { <Name> }` plus a binding and migration tag           |
| Adapters           | `packages/adapters/src/registry.ts`          | `registerAdapter(manifest, factory)`                           |
| MCP tools          | `apps/api/src/mcp/tools/index.ts`            | `defineOutreachTool(...)` entry                                     |
| Agent skills       | `apps/api/src/mcp/skills/registry.ts`        | A `WorkspaceSkill` entry                                       |
| Starter task types | `packages/core/src/tasks/starters.ts`        | A task type every workspace starts with; its own are data      |
| Settings sections  | `apps/api/src/platform/settings/registry.ts` | Section key, zod schema, scope                                 |
| App routes         | `apps/app/src/routes/`                       | New file route (TanStack Router file routing)                  |
| App navigation     | `apps/app/src/config/nav.ts`                 | Nav item                                                       |
| DB schema          | `packages/db/src/schema/index.ts`            | `export * from "./<feature>"`                                  |
| Migrations         | `packages/db/migrations/`                    | Next numbered `.sql` file                                      |

## Shared values

A value two files need is written once, and both import it (CR-207):

| Value                                                          | Where                                                                                          |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Policy numbers                                                 | `@ce/core/constants`, with docs/plan/CONSTANTS.md                                              |
| Units of time (`MS_PER_DAY`)                                   | `@ce/core/time`                                                                                |
| Permission keys (`RESOURCES_READ`)                             | `@ce/core/permissions`, with docs/permissions.md                                               |
| Id prefixes and what an id looks like (`idPattern("co")`)      | `@ce/core/ids`                                                                                 |
| Addresses of the app's screens (`APP_ROUTES.review`)           | `@ce/core/app-routes`; the app, notifications and agent tools link with them                   |
| What routes answer in common (`NOT_SIGNED_IN`, `jsonResponse`) | `apps/api/src/http/routes/platform/responses.ts`                                               |
| Closed lists several packages name (`COMMITMENT_KINDS`)        | `@ce/core/kinds`                                                                               |
| Statuses, event types and error codes                          | the schema, the event catalog and each feature's `errors.ts`; the type check refuses any other |
| Words on screen                                                | the message files of `apps/app`                                                                |

Tests may write a value out, so that a wrong change of the shared one fails.

## Lists

Every list of the API is described once with `defineList` (`apps/api/src/http/lists`, CR-208): the orders it can be read in and its filters. `listQuery` makes the route's query fields from it, so the API document, the client and the agents' tools follow, and `listRead` makes the database query.

- `limit` (LIST_PAGE_SIZE, at most LIST_PAGE_SIZE_MAX) and `cursor`; the answer is `{ items, nextCursor }`, and `nextCursor` is null on the last page. Pages follow the last row's values, never a count of rows to skip, so a row added or removed meanwhile moves nothing.
- `sort` names an order; a leading `-` reverses it. Offer an order only when an index answers it, and end it in a unique column. Its columns are never null.
- Each filter is a field of its own. A repeated field means any of its values; different fields must all match. Times are `<field>Since` (this or later) and `<field>Until` (before this).
- An index leads each list with `workspace_id`, what the route always asks for, and the order, ending in the unique column. `query-plans.test.ts` reads the plan of every order with every filter; add a new list, order or filter there. Words in a text (`q`) are the exception: see search below.
- A person's or company's `stage` is a stored column (CR-230). Triggers write to `place_marks` whose place may have changed, and `refreshPlaces` works those out: before a count or a list by stage, and in the cron job `stored_stages`. The expressions of `packages/db/src/repository/places.ts` stay the only rule, so a new table or column they read needs a trigger, and a step in `stored-stages.test.ts`.
- Search for a part of a name, address or domain asks the FTS5 indexes `companies_search` and `contacts_search`, which triggers keep (CR-230). Two letters are looked up in `companies_terms` and `contacts_terms`, the three-letter parts those indexes know (CR-235). A text that more than `SEARCH_INDEX_MATCHES_MAX` rows have, a single letter, or two letters that are not ASCII, is compared row by row in the order of the list.
- `countable` lists take `include=total` and answer `total`, the matching rows of all pages. Leave it off where a count would tell of rows the caller may not see.
- `fields` chooses the fields of the items (CR-211). `itemFields` says which columns each field of the item's schema is made of, `needs` the ones its view always uses. `read.wants("field")` tells the handler whether to look something up, and `read.trim` cuts the items. A short list without paging declares `chooses: itemsOf(answerSchema)` on its route and is trimmed for it. Add a new list to `every-list.test.ts`.
- `readPage` reads the page (and the total) with what the caller may see.
- Callers go the same way: the app reads further pages with `useNextPages` or `useEveryPage` (`apps/app/src/lib`) and ends the list with `NextPageButton` (CR-237), which reads on as the person scrolls, and a hand-written MCP list tool takes `...pageFields` and passes `pageQuery(input)` on (`mcp/tools/page.ts`, CR-212). Describe a query field with `.meta()`, so that the API document and the generated tools both say it; a tool leaves out fields marked `deprecated`.
- The fields lists paged with before (`before`, `after`, `offset`, `page`, and `next` in the answer) keep working through `legacy` (CR-209). A new list has none.
- A list that reads more than one table offers no `sort`: it takes `pagingQuery` only.
- The list adds its own access filters: a cursor or filter never widens what a caller sees.

Shared logic has one place too (CR-228). Look here before writing a helper:

- Core: `hasCode` and `isConflict` (`errors`), base64url (`base64`), `minutesOfClock` and the units of time (`time`).
- API: `platform/replaceable.ts` (what tests put their own in place of: clocks, `fetch`, overrides), `platform/digest.ts` (SHA-256, comparing in constant time), `platform/audit.ts` (one audit entry), `http/api-base.ts` (this API's address), `events/workspace.ts` (the workspace of an event), `features/suppression/address.ts` (an email address as it is compared).
- App: `messages/fill.ts` (`wordsOf`, for every `messages.ts`), `lib/refresh.ts` (reading again what a change made out of date), `lib/settings.ts` (saving a settings section), `lib/mailboxes.ts` (mailboxes and sending domains), `lib/session-store.ts`, `lib/copy-text.ts`, `components/copy-value.tsx` and `components/choice.tsx`.

## Data

- **D1 through Drizzle.** One schema file per feature in `packages/db/src/schema/`. Every workspace table has `workspace_id`, `created_at`, `updated_at`.
- **Scoped repository.** `db.forWorkspace(workspaceId)` returns query helpers that always filter by workspace. Raw `db` access is lint-blocked outside `packages/db`.
- **Ids** are prefixed ULIDs from `@ce/core/ids`: `ws_`, `usr_`, `mbx_`, `dom_`, `thr_`, `msg_`, `drf_`, `cmp_`, `seq_`, `enr_`, `co_`, `ct_`, `prs_`, `ofr_`, `evt_`, `cor_`, `app_`, `key_`, `tpl_`, `sig_`, `whk_`, `dlv_`, `cmt_` (account commitments), `acn_` (account notes), `rel_` (account relationships), `atr_` (attributes), `cms_` (suggested commitments, CR-131), `bkc_` (booking connections, CR-158), `mtg_` (meetings, CR-158), `sgn_` (site signals a workspace defines, CR-180), `tsk_` (tasks), `tty_` (task types) `wrk_` (agents at work on tasks) and `egr_` (first emails approved in groups, CR-185) and `trl_` (rules that add tasks; all CR-185) and `plt_` (placement tests, CR-252), `gol_` (goals) and `win_` (wins, both CR-255).
- **Atomic writes** use `db.batch([...])`, which D1 runs as one transaction. A state change and its outbox event are always in the same batch.
- **R2 keys:** `raw/<workspace>/<message>.eml`, `pages/<domain>/<hash>.html`, `exports/<workspace>/<id>.zip` (and `<id>-2.zip` on, for a large workspace), `events/<workspace>/<id>.jsonl.gz`, `imports/<workspace>/<import>/<part>.json` (while a large import runs). The prefixes that belong to a workspace are listed in `apps/api/src/config/blobs.ts`.
- **KV:** short-lived caches only (settings, sessions, OAuth state). Never the source of truth.
- **Migrations** are generated with `drizzle-kit`, committed, applied by `wrangler d1 migrations apply`, and never edited after merge.

## Events

- **Envelope:** `id`, `type`, `version`, `occurredAt`, `workspaceId`, `subject`, `actor`, `correlationId`, `causationId`, `payload`. Defined in `@ce/core/events`.
- **Names:** `noun.past_tense_verb`, for example `message.received`. Every type is registered in the catalog with a zod schema and a version.
- **Emit** through the unit of work: `uow.emit(event)` adds an outbox row to the same batch as the state change.
- **Dispatch:** after commit the dispatcher sends outbox rows to their topic queue; a cron sweeper re-sends anything left unsent after `OUTBOX_SWEEP_SECONDS`.
- **Handle:** handlers are small, single-purpose and idempotent. They record `(event_id, handler)` in `processed_events` in the same batch as their own changes. A handler never calls another handler; it emits.
- **Failures:** throw `AppError` with `kind`. `retryable` retries with `RETRY_DELAYS_SECONDS`; `permanent` acknowledges and emits a follow-up event; `poison` goes straight to dead letters.
- **Older events** (CR-231): the cron job `event_archive` moves a workspace's dispatched events from `outbox_events` to gzipped JSON Lines files in R2 after `EVENT_LIVE_DAYS`, listed in `event_archives`; an event a dead letter waits on stays. Read them through `events/archive.ts`. Code that needs an event of any age must not read `outbox_events` alone.
- **Payloads carry ids, not content.** Email bodies stay in R2.

## Long-running and ordered work

| Need                                                             | Use                                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| One contact's sequence, one company's research                   | Cloudflare Workflows (`SequenceWorkflow`, `ResearchWorkflow`)    |
| Everything for one mailbox: tokens, sync position, pacing, sends | `MailboxCoordinator` Durable Object, one per mailbox             |
| Live inbox updates for a workspace                               | `WorkspaceLive` Durable Object with WebSockets                   |
| Schedules                                                        | Cron Triggers: outbox sweep, catch-up sync, DNS checks, renewals |

## Adapters

Every external system sits behind an interface in `@ce/core/interfaces` (such as `MailboxAdapter`). Each adapter folder has `manifest.ts` (id, kind, config schema, secrets, scopes, `allowedFor`), `index.ts` (factory), and a contract test that runs the shared contract suite against the fake from `@ce/testing`. ESP adapters never list `cold` in `allowedFor`.

## No model of its own

Zorli calls no AI model (CR-186). What needs thinking is a task for the agents people connect over MCP (`apps/api/src/features/tasks/`, docs/REFERENCE.md): the product prepares the material, gives each task to one agent, checks the result in code and keeps what a prospect would see behind a person.

## Platform facade (BuildBase)

`apps/api/src/platform/buildbase/` is the only code that imports `@buildbase/sdk` (the root entry: the session client `BuildBase()`, `AuthApi`, `verifyWebhookSignature`), `@buildbase/sdk/server` or `@buildbase/sdk/mcp` (CR-011). The API never imports `@buildbase/sdk/react`. It exposes `getSession`, `requirePermission`, `serviceSession`, `credits.reserve/settle`, `notify`, `verifyWebhook`. Sessions are cached for `SESSION_CACHE_SECONDS`. The app uses `@buildbase/sdk/react` for the provider, sign-in redirect and the pre-built settings screens.

## Security

- Secrets live in the vault (`apps/api/src/platform/vault/`): AES-256-GCM with a per-account data key wrapped by `MASTER_KEY`.
- Every route declares its permission; the router refuses a route without one.
- Every inbound webhook is verified before parsing.
- Prospect websites and emails are untrusted data: given to agents as quoted content, never able to trigger a tool.
- Logs never contain secrets, tokens, email bodies or unmasked addresses.

## App (UI)

- Routes are files under `apps/app/src/routes/`; each screen has `index.tsx`, `components/`, `queries.ts` and tests.
- Data comes only from `@ce/client` hooks (React Query). No `fetch` in components.
- Components come only from `@ce/ui`: shadcn/ui components restyled through `design/system/assets/Code/shadcn-theme.css`, plus the product components (Letter, Evidence, ActivityLog and the rest). No raw colours, font sizes or spacing values: tokens only.
- Icons come only from the `@ce/ui` icons module (Lucide 1.64.0, one icon per meaning).
- Every data view has loading, empty and error states.
- Rows that can be changed together (CR-237): `useSelection` holds the ticked rows, `PickAllHead`, `PickCell` and `PickRow` draw the checkboxes, and `BulkBar` sends each row's own request, so every check still runs. A first email, a reply or a result for a prospect is never approved this way.
- A screen where a person decides one item after another finds the next one with `after` before it sends the decision, and opens it without waiting for the list. `useCurrentInView` scrolls the list to it.
- Letter typography is used only for text a prospect writes or reads; the marker highlight only for evidence quotes.
- All strings live in `apps/app/src/messages/en.json`.

## Testing

| Level               | Tool                              | What                                                                          |
| ------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| Unit                | Vitest                            | `packages/core`, pure functions, validators, renderers                        |
| Workers integration | `@cloudflare/vitest-pool-workers` | Routes, handlers, Durable Objects, Workflows against local D1, R2, KV, Queues |
| Adapter contract    | Vitest + fakes                    | Every adapter against the shared contract suite                               |
| Browser             | Playwright                        | User flows against the API with fakes                                         |

Tests never call real providers. `@ce/testing` provides fake BuildBase, Gmail, SMTP and IMAP servers.

## Budgets

| Budget                         | Limit     |
| ------------------------------ | --------- |
| API Worker bundle (compressed) | 3 MB      |
| App initial JavaScript (gzip)  | 250 KB    |
| Inbox list response, p95       | 300 ms    |
| Any single file                | 300 lines |
