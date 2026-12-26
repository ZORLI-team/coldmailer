# Features

Every feature with its acceptance criteria. Each criterion id (for example `AC-F022-3`) must appear in the name of at least one test. Behaviour details: `docs/REFERENCE.md`. Limits in capitals are in `CONSTANTS.md`.

## E1 Platform foundation

### F-001 Monorepo and tooling

Phase P0, priority must. Depends on: none. Built by: T-001, T-003.

pnpm workspaces with Turborepo, strict TypeScript, lint rules that enforce the import graph, and a Cloudflare build that runs every check.

- Story: As a contributor, I clone the repo, run one install and one dev command, and everything starts.

Acceptance criteria:

- [ ] `AC-F001-1` `pnpm install && pnpm dev` starts the app, the API and the fakes with no outside accounts.
- [ ] `AC-F001-2` Lint fails when a package imports across a forbidden edge listed in docs/ARCHITECTURE.md.
- [ ] `AC-F001-3` The Cloudflare build (Workers Builds, connected to the repository) runs `pnpm verify` before every deploy and fails on any error.
- [ ] `AC-F001-4` TypeScript runs in strict mode in every package with `noUncheckedIndexedAccess` on.

Limits: Node 22 LTS; One package manager: pnpm

- Cloudflare: Workers, Wrangler

Testing: A full `pnpm verify` run; lint rule fixtures for allowed and forbidden imports.

### F-002 Plan tracking

Phase P0, priority must. Depends on: F-001. Built by: T-002.

The markdown plan in docs/plan records each task's status, evidence and checks, so any session can pick up where the last stopped.

- Story: As an agent, I find the next task and record my progress in one file.

Acceptance criteria:

- [ ] `AC-F002-1` docs/plan/TASKS.md shows each task's status (todo, in progress, blocked, in review, done) and is updated in the same commit as the task's code.
- [ ] `AC-F002-2` A task is marked done only when every check listed for it is ticked, with evidence (test names, checklist ids).
- [ ] `AC-F002-3` A blocked task states why and adds an entry to docs/plan/CHANGE-REQUESTS.md.
- [ ] `AC-F002-4` Gate tasks move to done only after a person writes their approval in TASKS.md.

Testing: Review of TASKS.md updates at each gate.

### F-003 Core primitives

Phase P0, priority must. Depends on: F-002. Built by: T-005.

Constants, typed errors with failure kinds, prefixed ids, the structured logger and zod helpers in @ce/core.

- Story: As a developer, I import every policy number, error type and id generator from one package.

Acceptance criteria:

- [ ] `AC-F003-1` Every value in docs/plan/CONSTANTS.md is exported from `@ce/core/constants` with its unit in the name or type.
- [ ] `AC-F003-2` `AppError` carries `kind` (retryable, permanent, poison), a stable `code` and safe `details`.
- [ ] `AC-F003-3` `newId(prefix)` returns a sortable ULID with one of the registered prefixes and rejects unknown prefixes.
- [ ] `AC-F003-4` The logger writes one JSON line per call with correlation id and masks email addresses and secrets.

Testing: Unit tests only.

### F-004 Data layer

Phase P0, priority must. Depends on: F-003. Built by: T-006.

D1 through Drizzle with append-only migrations and a repository that always scopes by workspace.

- Story: As a developer, I cannot accidentally read another workspace's rows.

Acceptance criteria:

- [ ] `AC-F004-1` `db.forWorkspace(id)` adds the workspace filter to every read, update and delete it builds.
- [ ] `AC-F004-2` Lint blocks importing the raw Drizzle client outside packages/db.
- [ ] `AC-F004-3` `db.batch()` commits a state change and its outbox rows together or not at all.
- [ ] `AC-F004-4` Migrations apply cleanly from empty on local D1, and an edited existing migration fails `pnpm verify`.

Limits: 10 GB per D1 database; Scale path: per-workspace SQLite Durable Object, not in MVP

- Cloudflare: D1
- Data: `settings`, `audit_log`, `outbox_events`, `processed_events`, `dead_letters`

Testing: Workers integration tests on local D1; cross-workspace read attempts must return nothing.

### F-005 Event bus

Phase P0, priority must. Depends on: F-004. Built by: T-007, T-009.

Outbox, dispatcher, topic queues, idempotent handlers, retries by failure kind and dead letters.

- Story: As a developer, I emit an event with my change and know it will be delivered at least once and handled once.

Acceptance criteria:

- [ ] `AC-F005-1` An event written with a state change is delivered to its topic queue even if the Worker stops right after the commit (sweeper).
- [ ] `AC-F005-2` A handler that already processed an event id does nothing on redelivery.
- [ ] `AC-F005-3` Retryable failures retry on the RETRY_DELAYS_SECONDS schedule; permanent failures are acknowledged and emit a follow-up event; poison goes straight to dead letters.
- [ ] `AC-F005-4` Every dead-lettered message is stored in `dead_letters` with handler, error, attempts and timestamps, and can be replayed with its original event id.
- [ ] `AC-F005-5` Emitting an unregistered event type or a payload that fails its schema throws before commit.

Limits: Payloads carry ids, never email bodies; Queues: mail, ai, send, research, tracking, delivery, system

- Cloudflare: Queues, Cron Triggers
- Emits: `dead_letter.created`, `dead_letter.replayed`
- Data: `outbox_events`, `processed_events`, `dead_letters`

Testing: Workers integration with injected failures.

### F-006 Observability and event explorer

Phase P0, priority must. Depends on: F-005. Built by: T-008, T-010.

Correlation ids everywhere, structured logs, metrics in Analytics Engine, and an event explorer API.

- Story: As an admin, I search a contact or thread and see every step that happened to it, with errors and retries.

Acceptance criteria:

- [ ] `AC-F006-1` Every request, queue message, Workflow run and outgoing call carries a correlation id; a new one is created only at entry points.
- [ ] `AC-F006-2` `GET /v1/events` filters by correlation id, subject id, type and time, scoped to the caller's workspace.
- [ ] `AC-F006-3` Each handler run writes a metric point (type, handler, outcome, duration) to Analytics Engine.
- [ ] `AC-F006-4` Alerts fire through the notification layer when dead letters stay unresolved past DLQ_ALERT_MINUTES or queue lag passes QUEUE_LAG_ALERT_MINUTES.

- Cloudflare: Workers Logs, Workers traces, Analytics Engine
- Emits: `alert.raised`
- API: `GET /v1/events`, `GET /v1/events/{id}`, `GET /v1/dead-letters`, `DELETE /v1/dead-letters/{id}`, `POST /v1/dead-letters/{id}/replay`

Testing: Integration: one inbound message produces a linked timeline.

### F-007 API Worker skeleton and runtime config

Phase P0, priority must. Depends on: F-005. Built by: T-004, T-008, T-072.

The Hono Worker with route, handler and binding registries, OpenAPI generation, and the app's runtime config endpoint.

- Story: As a self-hoster, I deploy one build and point it at my domain without rebuilding.

Acceptance criteria:

- [ ] `AC-F007-1` Every route declares a permission (or `public`) and the router refuses to register one without it.
- [ ] `AC-F007-2` The OpenAPI document is generated from route zod schemas and committed; `pnpm verify` fails if it is stale.
- [ ] `AC-F007-3` `GET /config.json` returns the API base URL and BuildBase public ids from settings, never secrets.
- [ ] `AC-F007-4` CORS allows only configured app origins on the same registrable domain, with credentials.

- Cloudflare: Workers, KV
- API: `GET /config.json`, `GET /health`, `GET /openapi.json`

Testing: Integration tests for registry rules and CORS.

### F-008 Vault

Phase P0, priority must. Depends on: F-004. Built by: T-006, T-011.

Encrypted storage for every secret: provider app secrets, tokens, API keys, BuildBase credentials.

- Story: As an admin, I paste a secret once and it is never shown or logged again.

Acceptance criteria:

- [ ] `AC-F008-1` Secrets are encrypted with AES-256-GCM using a per-account data key wrapped by MASTER_KEY.
- [ ] `AC-F008-2` No API returns a secret value; reads return a masked form (last 4 characters) and metadata only.
- [ ] `AC-F008-3` Replacing or deleting a secret writes an audit entry with who and when; runtime use only updates last_used_at.
- [ ] `AC-F008-4` With a wrong MASTER_KEY the Worker refuses to start secret-dependent features and reports a clear health error.

- Data: `vault_entries`, `data_keys`

Testing: Unit crypto round trips; integration for masking and audit.

### F-009 First-run setup

Phase P0, priority must. Depends on: F-008. Built by: T-013, T-019.

A setup page guarded by SETUP_TOKEN that stores BuildBase credentials and creates the first instance admin.

- Story: As a self-hoster, I finish setup in the browser without editing environment files beyond two secrets.

Acceptance criteria:

- [ ] `AC-F009-1` Before setup, every route except setup and health returns 503 with a setup message.
- [ ] `AC-F009-2` The setup page tests BuildBase credentials with a token exchange before saving them to the vault.
- [ ] `AC-F009-3` The first person to sign in after setup becomes instance admin, and SETUP_TOKEN stops working.
- [ ] `AC-F009-4` Setup can be rerun only by an instance admin, never with the token again.

- Screens: Setup screen
- API: `POST /v1/setup/verify`, `POST /v1/setup/buildbase`

Testing: Integration: full first-run path with fake BuildBase.

### F-010 Console-managed settings

Phase P0, priority must. Depends on: F-005, F-008. Built by: T-012.

Versioned instance and workspace settings with a section registry, KV cache and change events.

- Story: As an admin, I change a setting and it applies without a redeploy.

Acceptance criteria:

- [ ] `AC-F010-1` Each settings section has a zod schema, a scope (instance or workspace) and a default.
- [ ] `AC-F010-2` A change bumps the version, emits setting.changed and clears the cache within SETTINGS_CACHE_SECONDS.
- [ ] `AC-F010-3` Workspace overrides cannot exceed instance-defined limits.
- [ ] `AC-F010-4` Every change is in the audit log with actor, before and after (secrets excluded).

- Emits: `setting.changed`
- Data: `settings`
- API: `GET/PUT /v1/settings/{section}`

Testing: Integration on cache invalidation and limit enforcement.

## E2 Accounts and access

### F-011 BuildBase sign-in and sessions

Phase P0, priority must. Depends on: F-007, F-009. Built by: T-003, T-004, T-014.

Hosted BuildBase sign-in completed by the API Worker, sessions cached briefly, service sessions for background work.

- Story: As a user, I sign in with BuildBase and stay signed in across the app.

Acceptance criteria:

- [ ] `AC-F011-1` `POST /v1/auth/verify` swaps the hosted sign-in code for a session and sets an HttpOnly, Secure, SameSite=Lax cookie.
- [ ] `AC-F011-2` Each request validates the session with BuildBase at most once per SESSION_CACHE_SECONDS; a 401 from BuildBase signs the user out.
- [ ] `AC-F011-3` Background work uses a service session from the org-token exchange, cached and renewed, never a user's session.
- [ ] `AC-F011-4` Sensitive routes (connect mailbox, export, deleting a person, secrets) require a sign-in within RECENT_SIGNIN_FOR_SENSITIVE_MINUTES.

- BuildBase: Authentication, Server SDK
- API: `POST /v1/auth/verify`, `GET /v1/auth/session`, `POST /v1/auth/signout`

Testing: Integration with fake BuildBase; Playwright sign-in flow.

### F-012 Workspace provisioning, roles and permissions

Phase P0, priority must. Depends on: F-011. Built by: T-015, T-078.

Workspaces and members come from BuildBase; our D1 mirrors ids through verified webhooks; routes check custom permissions.

- Story: As a workspace admin, I invite someone in BuildBase and they can use the product with the role I gave them.

Acceptance criteria:

- [ ] `AC-F012-1` A verified workspace.created webhook provisions the workspace's settings and defaults exactly once.
- [ ] `AC-F012-2` workspace.deleted archives the workspace and stops its mailboxes, sequences and research.
- [ ] `AC-F012-3` The permission keys listed in docs/permissions.md are checked through BuildBase on every protected route.
- [ ] `AC-F012-4` Unsigned or replayed webhooks are rejected and logged without side effects.

- BuildBase: Workspaces, Access control, Webhooks
- Emits: `workspace.provisioned`, `workspace.archived`, `member.role_changed`
- API: `POST /v1/webhooks/buildbase`

Testing: Integration with signed fake webhooks.

### F-013 Ownership and sharing

Phase P0, priority must. Depends on: F-012. Built by: T-016.

Every resource has an owner and a scope: personal, shared or instance; a member leaving triggers transfer.

- Story: As a member, my personal personas and private mailboxes are invisible to others unless I share them.

Acceptance criteria:

- [ ] `AC-F013-1` A visibility resolver returns the resources a member may see for each resource type in the ownership table.
- [ ] `AC-F013-2` Sharing changes scope without copying; un-sharing is refused while a campaign uses the item.
- [ ] `AC-F013-3` When a member leaves, an admin picks who receives their personal items; mailboxes are disconnected and await reconnection.
- [ ] `AC-F013-4` Private mailbox content is never returned to admins unless the workspace setting allows it, and each such read is audited.

- Data: `resource_scopes`

Testing: Unit tests for the resolver across every scope combination.

## E3 Mailboxes and sending

### F-017 Provider apps

Phase P1, priority must. Depends on: F-008, F-010, F-013. Built by: T-021.

Any number of Google OAuth app registrations, at instance or workspace level, managed in the console.

- Story: As an agency admin, I add each client's own Internal Google app and connect their mailboxes through it.

Acceptance criteria:

- [ ] `AC-F017-1` Admins add, edit and disable provider apps; secrets go to the vault and show masked.
- [ ] `AC-F017-2` The console shows the redirect URI to register and, for Google, the Pub/Sub topic fields (optional).
- [ ] `AC-F017-3` A workspace sees its own apps first, then instance apps; members pick by name when several exist.
- [ ] `AC-F017-4` Health shows status (Active, Testing warning, Broken), mailboxes using it and refresh failures in 24 hours.

- Emits: `provider_app.added`, `provider_app.broken`
- Data: `provider_apps`
- Screens: Settings: provider apps
- API: `/v1/provider-apps`

Testing: Integration; Playwright add-app flow.

### F-018 Mailbox connection

Phase P1, priority must. Depends on: F-017. Built by: T-023, T-040.

Connect mailboxes through a provider app's OAuth flow or SMTP and IMAP credentials; each mailbox has one owner and workspace.

- Story: As a member, I connect several mailboxes and choose whether each is shared or private.

Acceptance criteria:

- [ ] `AC-F018-1` OAuth uses a one-time state (OAUTH_STATE_TTL_SECONDS) with PKCE and records the issuing provider app on the mailbox.
- [ ] `AC-F018-2` A mailbox address already connected in another workspace is refused with a clear message.
- [ ] `AC-F018-3` SMTP and IMAP credentials are tested before saving; only ports 465, 587 and 993 are accepted.
- [ ] `AC-F018-4` Removing a mailbox revokes tokens, stops sync and moves its enrolments to another pool mailbox or pauses them.

Limits: One workspace per mailbox address

- Emits: `mailbox.connected`, `credential.connected`, `credential.removed`
- Data: `mailboxes`, `mailbox_credentials`
- Screens: Connect a mailbox
- API: `/v1/mailboxes`, `/v1/oauth/{provider}/callback`

Testing: Integration with fake OAuth providers.

### F-019 Gmail adapter

Phase P1, priority must. Depends on: F-018, F-021. Built by: T-024, T-025.

Send in-thread through the Gmail API and read changes by history polling by default, with optional Pub/Sub push.

- Story: As a user with Google Workspace, my sends appear in my Sent folder and replies arrive within minutes.

Acceptance criteria:

- [ ] `AC-F019-1` Replies are sent with the Gmail thread id plus In-Reply-To and References headers.
- [ ] `AC-F019-2` Polling reads history from the stored position every GMAIL_POLL_SECONDS; push mode verifies the Pub/Sub token before waking the coordinator.
- [ ] `AC-F019-3` An expired history position triggers a re-read of open outreach threads, then a fresh position.
- [ ] `AC-F019-4` The adapter passes the shared mailbox contract suite against the fake Gmail server.

Limits: Gmail read scopes are restricted: self-hosters use an Internal app; hosted needs Google verification

Testing: Contract suite against fake Gmail.

### F-020 SMTP and IMAP adapter

Phase P1, priority must. Depends on: F-018, F-021. Built by: T-024, T-026.

Send over SMTP (465 or 587 with STARTTLS) and read over IMAP (993) using Workers TCP sockets; save sent copies with IMAP APPEND.

- Story: As a user on Zoho or a hosting provider, I can send and receive like Gmail users.

Acceptance criteria:

- [ ] `AC-F020-1` Plaintext connections are refused; TLS is required.
- [ ] `AC-F020-2` Polling fetches messages above the last seen UID every IMAP_POLL_SECONDS and handles a UIDVALIDITY change by resyncing outreach threads.
- [ ] `AC-F020-3` Every sent message is appended to the Sent folder so the user's mail app shows it.
- [ ] `AC-F020-4` The adapter passes the shared mailbox contract suite against the fake SMTP and IMAP servers.

Limits: No port 25; Delay of 1 to 2 minutes for replies

- Cloudflare: TCP sockets

Testing: Contract suite against fake servers.

### F-021 Mailbox coordinator

Phase P1, priority must. Depends on: F-018, F-005. Built by: T-022, T-027.

One Durable Object per mailbox owning tokens, sync position, pacing, warm-up ramp and health.

- Story: As a user, my mailbox never exceeds its daily cap and pauses itself before damage.

Acceptance criteria:

- [ ] `AC-F021-1` Access tokens refresh TOKEN_REFRESH_SKEW_SECONDS before expiry; invalid_grant sets Reconnect needed and pauses sends.
- [ ] `AC-F021-2` Send slots respect the daily cap, the ramp (RAMP_START_PER_DAY plus RAMP_STEP_PER_DAY) and random spacing between SEND_SPACING_MIN_SECONDS and SEND_SPACING_MAX_SECONDS. An approved reply counts toward the cap but does not wait for it (CR-200). Emails that wait go in turn: follow-ups first, then whoever has waited longest (CR-201).
- [ ] `AC-F021-3` Bounce rate above BOUNCE_PAUSE_RATE, from BOUNCE_PAUSE_MIN bounces on, over BOUNCE_PAUSE_WINDOW_DAYS pauses the mailbox and notifies the owner.
- [ ] `AC-F021-4` A catch-up sync runs every CATCHUP_SYNC_MINUTES regardless of push.

- Cloudflare: Durable Objects
- Emits: `credential.refreshed`, `credential.refresh_failed`, `credential.revoked`, `mailbox.health_changed`, `mailbox.paused`, `mailbox.resumed`

Testing: Durable Object tests with fake clocks.

### F-022 Sending domains and DNS checks

Phase P1, priority must. Depends on: F-018. Built by: T-028, T-040.

Add sending domains, check MX, SPF, DKIM and DMARC over DNS-over-HTTPS, recheck daily, block the main company domain.

- Story: As an admin, I see exactly which DNS record is missing and copy it.

Acceptance criteria:

- [ ] `AC-F022-1` A domain cannot send until MX, SPF, DKIM and DMARC all pass.
- [ ] `AC-F022-2` Checks run on add, on demand and daily; a failure pauses that domain's mailboxes and notifies owners.
- [ ] `AC-F022-3` The workspace's main domain is blocked for cold campaigns.
- [ ] `AC-F022-4` With a Cloudflare DNS token, SPF and DMARC records can be written for the user.

Limits: At most MAX_MAILBOXES_PER_DOMAIN mailboxes per domain; Warn at DOMAIN_WARN_DAILY_VOLUME sends a day per primary domain

- Emits: `domain.checked`, `domain.failed`
- Data: `sending_domains`
- Screens: Mailboxes and domains

Testing: Integration with a fake DNS resolver.

### F-023 Suppression and unsubscribe

Phase P1, priority must. Depends on: F-005, F-013. Built by: T-029.

Account-wide do-not-contact list checked before every send, RFC 8058 one-click unsubscribe and a confirmation page.

- Story: As a recipient, one click stops all mail from this sender for good.

Acceptance criteria:

- [ ] `AC-F023-1` Every cold email carries List-Unsubscribe (https and mailto) and List-Unsubscribe-Post headers.
- [ ] `AC-F023-2` POST to the unsubscribe URL suppresses immediately; GET only shows a page with a confirm button.
- [ ] `AC-F023-3` A suppressed address stops every enrolment in every workspace and blocks future sends.
- [ ] `AC-F023-4` Deleting a person keeps a hash on the suppression list so they are never re-added.

- Emits: `unsubscribe.received`, `contact.suppressed`
- Data: `suppressions`
- API: `GET/POST /u/{token}`

Testing: Integration; Playwright confirm page; scanner GET never suppresses.

### F-024 Send interface, templates and signatures

Phase P1, priority must. Depends on: F-021, F-023. Built by: T-030.

One OutboundMessage shape and send method for every adapter, templates with named AI slots, signatures per mailbox and member, and a content lint.

- Story: As a developer, everything that sends (sequences, inbox replies, API) goes through one function.

Acceptance criteria:

- [ ] `AC-F024-1` Every send carries an idempotency key; a retry never sends twice.
- [ ] `AC-F024-2` Templates render slots from data and fail when a required slot is empty.
- [ ] `AC-F024-3` First emails fail the lint above FIRST_EMAIL_MAX_WORDS words or FIRST_EMAIL_MAX_LINKS links.
- [ ] `AC-F024-4` The sent message is stored (raw in R2, row in D1) with its Message-ID for threading.

- Emits: `send.requested`, `send.blocked`, `message.sent`, `send.failed`
- Data: `messages`, `templates`, `signatures`

Testing: Unit renderer and lint; integration send path.

## E4 Inbox and AI replies

### F-025 Inbound sync and threading

Phase P1, priority must. Depends on: F-019, F-020, F-024. Built by: T-031, T-073.

Read changes from each mailbox, keep only outreach mail, store raw copies, match threads and link contacts.

- Story: As a user, every reply to my outreach lands in the right thread within minutes, and my personal mail is never stored.

Acceptance criteria:

- [ ] `AC-F025-1` Messages not in a thread we started and not from a known contact or company domain are skipped before storage.
- [ ] `AC-F025-2` Thread matching uses In-Reply-To and References, then provider thread id, then sender plus subject.
- [ ] `AC-F025-3` Bounces are detected from delivery status reports and update suppression and mailbox health.
- [ ] `AC-F025-4` The same message delivered twice is stored once.

- Cloudflare: R2, Queues
- Emits: `mail.notification_received`, `message.received`, `message.stored`, `message.skipped`, `thread.matched`, `bounce.detected`
- Data: `threads`, `messages`

Testing: Integration with fixtures of real-world MIME, including forwards and CCs.

### F-026 AI model layer

Phase P1, priority must. Depends on: F-008, F-010. Built by: T-032.

ModelProvider interface, factory, profiles and the resolution order, with Workers AI as default and AI Gateway as transport.

- Story: As an admin, I choose models per workspace, mailbox, campaign or member, and can plug in any provider.

Acceptance criteria:

- [ ] `AC-F026-1` Resolution picks the most specific profile in order: request, campaign, mailbox, member, workspace, instance, skipping profiles that lack a needed capability.
- [ ] `AC-F026-2` Adding a provider means one adapter file and a manifest; no other code changes.
- [ ] `AC-F026-3` Every call records tokens, latency, profile and estimated cost, and respects spend caps.
- [ ] `AC-F026-4` Admins can restrict members to an allowed list of providers.

- Cloudflare: Workers AI, AI Gateway
- Data: `model_profiles`, `model_usage`
- Screens: Settings: models

Testing: Unit resolution tests; contract tests against the fake model server.

### F-027 Triage

Phase P1, priority must. Depends on: F-025, F-026. Built by: T-033.

Rules then a small model classify each new message, label the thread and run automatic actions.

- Story: As a user, out-of-office and unsubscribe replies handle themselves, and interested replies reach me first.

Acceptance criteria:

- [ ] `AC-F027-1` Bounces and auto-replies are recognised by headers before any model call.
- [ ] `AC-F027-2` The classifier returns intent, confidence, summary, questions, proposed times, return date and referral as validated JSON.
- [ ] `AC-F027-3` Below TRIAGE_CONFIDENCE_MIN the thread is labelled Needs a look for a person.
- [ ] `AC-F027-4` Each intent runs its actions from the intent table in the flows spec (stop, pause, suppress, create referral).

- Emits: `triage.completed`, `triage.needs_review`
- Consumes: `message.stored`

Testing: Evaluation set of labelled replies with an accuracy floor in `pnpm verify`.

### F-028 Unified inbox and search

Phase P1, priority must. Depends on: F-025, F-013. Built by: T-034, T-037.

One query across every mailbox a member may see, filters, saved views, full-text search and live updates.

- Story: As a member, I see all my inboxes as one, or filter to one, and search across them.

Acceptance criteria:

- [ ] `AC-F028-1` The thread list is one D1 query over visible mailbox ids, newest activity first, paged by time and id.
- [ ] `AC-F028-2` Filter counts come from event-maintained counters, not recounts.
- [ ] `AC-F028-3` Search uses an FTS5 index over subject, participants and cleaned body text, limited to visible mailboxes.
- [ ] `AC-F028-4` Open views receive changes over the workspace's WebSocket, filtered by visibility.

Limits: INBOX_PAGE_SIZE threads per page; p95 under INBOX_LIST_P95_MS

- Cloudflare: D1 FTS5, Durable Objects
- Data: `threads`, `thread_counters`, `saved_views`
- Screens: Inbox
- API: `GET /v1/threads`, `GET /v1/search`, `WS /v1/live`

Testing: Integration with seeded data; Playwright inbox flow.

### F-029 Reply drafting

Phase P1, priority must. Depends on: F-027, F-026. Built by: T-035.

Drafts built from ten context layers, checked by code before anyone sees them, with quick rewrites.

- Story: As a member, I open an interested reply and find a good draft waiting.

Acceptance criteria:

- [ ] `AC-F029-1` Context includes rules, voice, offer facts, angle, company, contact, thread, triage, memory and scheduling, trimmed in the documented order.
- [ ] `AC-F029-2` Every claim about the prospect must cite stored evidence, and every product claim must match an offer fact or approved answer.
- [ ] `AC-F029-3` A failed check regenerates once (DRAFT_MAX_REGENERATIONS); a second failure lands as Needs your input.
- [ ] `AC-F029-4` A new message from the prospect marks any waiting draft outdated and redrafts it.

- Emits: `draft.created`, `draft.outdated`, `draft.check_failed`
- Data: `drafts`

Testing: Unit context-assembly tests; checker tests with planted fabrications.

### F-030 Approval and sending replies

Phase P1, priority must. Depends on: F-029, F-024. Built by: T-036, T-037.

Draft states, approval permissions, an undo window and in-thread sending from the receiving mailbox.

- Story: As an approver, I approve or edit a draft and it goes out in the same thread, with a short undo.

Acceptance criteria:

- [ ] `AC-F030-1` Only the assignee, admins or reviewers (shared mailboxes) and the owner (private mailboxes) can approve.
- [ ] `AC-F030-2` Approval starts an UNDO_WINDOW_SECONDS timer on the coordinator; undo returns the draft to Needs approval.
- [ ] `AC-F030-3` The edited-versus-drafted difference, approver and times are stored for every sent reply.
- [ ] `AC-F030-4` Reminders after APPROVAL_REMINDER_WORKING_HOURS and escalation after APPROVAL_ESCALATE_HOURS.

- Emits: `draft.approved`, `draft.discarded`
- Screens: Inbox composer

Testing: Durable Object timer tests; Playwright approve and undo.

### F-031 Notifications

Phase P1, priority must. Depends on: F-012, F-005. Built by: T-038.

Outreach events reach people through BuildBase email and push with their preferences.

- Story: As a member, I get a push when a prospect is interested and choose which events reach me.

Acceptance criteria:

- [ ] `AC-F031-1` Interested reply, draft awaiting approval, mailbox disconnected, research finished and gate-level alerts are sent through BuildBase notification events.
- [ ] `AC-F031-2` Users manage channels in BuildBase's notification preferences screen.
- [ ] `AC-F031-3` Withdrawn by CR-147. A Slack incoming webhook URL, stored in the vault, receives interested-reply alerts when set.

- BuildBase: Notifications, Push
- Emits: `notification.sent`

Testing: Integration with fake BuildBase notifications.

## E5 Sequences

### F-032 Sequence engine

Phase P1, priority must. Depends on: F-024, F-027, F-021. Built by: T-039, T-040, T-041, T-073.

Versioned sequences run by one Workflow per enrolment: wait for the send window, check, reserve a slot, render, send, wait for an event or the next step.

- Story: As a user, a reply from anyone at a company stops every sequence there before another email goes out.

Acceptance criteria:

- [ ] `AC-F032-1` Each step waits until the next send window in the prospect's time zone (SEND_WINDOW_START to SEND_WINDOW_END, SEND_WINDOW_DAYS).
- [ ] `AC-F032-2` Between steps the Workflow waits for reply, bounce or unsubscribe events with the step delay as timeout.
- [ ] `AC-F032-3` Pre-send checks stop the run on reply, suppression or company stop and record the reason; an unhealthy mailbox or a failing or removed domain holds the run (paused, with its reason) and it tries again later or as soon as the mailbox or domain is back (reworded by CR-123).
- [ ] `AC-F032-4` Follow-ups reply in the same thread; edits to a sequence create a new version used by new enrolments.
- [ ] `AC-F032-5` Across 500 simulated enrolments with replies injected at random times, no step is sent after a reply was stored.

- Cloudflare: Workflows
- Emits: `enrollment.started`, `enrollment.stopped`, `enrollment.completed`
- Data: `sequences`, `sequence_steps`, `enrollments`
- Screens: Campaign sequence

Testing: Workflow tests with fake clock; the 500-run stop-on-reply test.

## E6 Prospecting and research

### F-033 Offers

Phase P2, priority must. Depends on: F-013. Built by: T-043.

What the workspace sells: one-liner, value props, proof points, pricing policy and approved answers.

- Story: As a founder, I describe my product once and every draft uses only these facts.

Acceptance criteria:

- [ ] `AC-F033-1` Offers are shared within the workspace and versioned.
- [ ] `AC-F033-2` The agent can draft an offer from a product URL; a person saves it.
- [ ] `AC-F033-3` Approved answers saved from the inbox attach to the offer.

- Data: `offers`, `approved_answers`
- Screens: Offer editor

Testing: Integration CRUD; agent draft with fake model.

### F-034 Personas and the persona builder

Phase P2, priority must. Depends on: F-033, F-026. Built by: T-044, T-045.

Versioned personas, personal or shared, built in a chat with an agent that reads the offer's site and proposes search terms.

- Story: As a founder, I describe who I sell to in a chat and get a usable persona with reasons.

Acceptance criteria:

- [ ] `AC-F034-1` A persona holds titles, seniority, company filters, signals, keywords, negatives, pains, disqualifiers and research settings, each with a why note.
- [ ] `AC-F034-2` Versions are immutable once a campaign uses them; edits create a new version.
- [ ] `AC-F034-3` The builder agent runs on the Agents SDK with tools to read pages through Browser Run and update the persona draft.
- [ ] `AC-F034-4` Personal personas are visible only to their owner unless shared.

- Cloudflare: Agents SDK, Browser Run
- Data: `personas`, `persona_versions`
- Screens: Persona builder

Testing: Agent tool tests with fakes; Playwright chat to saved version.

### F-035 Shared template library

Phase P2, priority should. Depends on: F-034. Built by: T-046.

Persona templates, sequence templates and industry playbooks kept in BuildBase Collections and offered to every workspace.

- Story: As a new user, I start from a template instead of a blank persona.

Acceptance criteria:

- [ ] `AC-F035-1` Templates are read with the BuildBase server client and cached.
- [ ] `AC-F035-2` Starting from a template copies it into the workspace as a new personal item.

- BuildBase: Collections

Testing: Integration with fake BuildBase Collections.

### F-036 Prospect import and discovery

Phase P2, priority must. Depends on: F-013, F-023. Built by: T-047.

CSV import of companies and contacts, and domain lists.

- Story: As a user, I upload a CSV or paste domains and they become companies ready for research.

Acceptance criteria:

- [ ] `AC-F036-1` CSV import maps columns, normalises domains, dedupes against the workspace and reports skipped rows with reasons.
- [ ] `AC-F036-2` Suppressed and do-not-contact domains are dropped at import.
- [ ] `AC-F036-3` Withdrawn by CR-147. Discovery adapters implement DiscoveryAdapter; none runs without a workspace key and explicit enablement.

Not in scope: Bundled contact database

- Data: `companies`, `contacts`, `imports`
- Screens: Companies: import

Testing: Unit CSV parsing with messy fixtures; integration dedupe.

### F-037 Research workflow

Phase P2, priority must. Depends on: F-034, F-036, F-026. Built by: T-048.

One Workflow per company: fetch persona pages, fall back to Browser Run, extract to a schema, save evidence.

- Story: As a user, each company gets a short brief with quoted evidence I can check.

Acceptance criteria:

- [ ] `AC-F037-1` Fetches at most RESEARCH_MAX_PAGES pages per company, honours robots.txt and caches pages for PAGE_CACHE_DAYS in R2.
- [ ] `AC-F037-2` Extraction returns the documented fields as validated JSON from the configured model.
- [ ] `AC-F037-3` Evidence stores source URL, the exact snippet, capture time and page hash; snippets must appear in the stored page.
- [ ] `AC-F037-4` Sites that block us are marked thin research and flagged for review.

- Cloudflare: Workflows, Browser Run, R2
- Emits: `research.started`, `research.completed`, `research.failed`
- Data: `research_briefs`, `evidence`

Testing: Workflow tests with a fake web and fake model.

### F-038 Fit scoring

Phase P2, priority must. Depends on: F-037. Built by: T-049.

Persona rules first, then a model score with a one-line reason; companies under the threshold go to a rejected list.

- Story: As a user, I see why each company was accepted or rejected and can rescue false negatives.

Acceptance criteria:

- [ ] `AC-F038-1` Hard rules (size, region, disqualifiers) run before any model call.
- [ ] `AC-F038-2` The model returns a 0 to 100 score with a reason; the persona sets the threshold (FIT_THRESHOLD_DEFAULT).
- [ ] `AC-F038-3` Rejected companies keep their reason and can be moved back by a person.

- Emits: `company.scored`

Testing: Unit rules; evaluation set for scores.

### F-039 Contact finding and verification

Phase P2, priority must. Depends on: F-037. Built by: T-050.

Find people from team pages and patterns, check addresses, and keep provenance.

- Story: As a user, I only email addresses that are likely to exist, and I can say where each came from.

Acceptance criteria:

- [ ] `AC-F039-1` People are found from saved pages first; at most MAX_CONTACTS_PER_COMPANY per company match the persona.
- [ ] `AC-F039-2` Built-in checks cover syntax, domain MX and the domain's learned pattern.
- [ ] `AC-F039-3` Only valid addresses, or risky ones when the workspace accepts risk, can be enrolled; free-mail domains are excluded by default.
- [ ] `AC-F039-4` Each email stores its source and check date and is re-checked after REVERIFY_EMAIL_AFTER_DAYS.

- Data: `contact_emails`

Testing: Unit pattern learning; integration with fake DNS.

### F-040 Angle writer and evidence check

Phase P2, priority must. Depends on: F-038, F-039, F-024. Built by: T-051.

Write the use case, pain hypothesis and first-email slots for each contact, and reject any claim without stored evidence.

- Story: As a reviewer, every claim in a draft is numbered and points to a quote I can see.

Acceptance criteria:

- [ ] `AC-F040-1` Angle output is validated JSON with use case, pain, slot texts, claims and evidence ids.
- [ ] `AC-F040-2` A code check confirms every cited snippet exists verbatim in stored evidence; failures regenerate once, then flag.
- [ ] `AC-F040-3` Drafts pass the first-email lint before reaching review.

- Emits: `angle.drafted`
- Data: `angles`

Testing: Checker tests with planted fabrications.

### F-041 Review queue and calibration

Phase P2, priority must. Depends on: F-040. Built by: T-052.

Approve, edit or reject each researched contact; reasons feed back into the persona; a 10-company calibration before full runs.

- Story: As a founder, I approve good prospects quickly and the persona gets better from my rejections.

Acceptance criteria:

- [ ] `AC-F041-1` Approve enrols the contact into the campaign; reject records a reason from a fixed list.
- [ ] `AC-F041-2` Calibration researches CALIBRATION_SAMPLE_SIZE companies and turns fit or not-fit marks into proposed persona changes.
- [ ] `AC-F041-3` Unedited approvals and edits are recorded per persona and angle for results.

- Emits: `angle.approved`
- Screens: Review queue

Testing: Playwright review flow.

### F-042 Campaigns and company ownership

Phase P2, priority must. Depends on: F-041, F-032. Built by: T-053.

Campaigns tie an offer, persona version, sequence, mailbox pool and model profile; the first campaign to reach a company holds it.

- Story: As a team, we never email the same company from two campaigns at once.

Acceptance criteria:

- [ ] `AC-F042-1` A campaign cannot launch until its mailboxes and domains pass checks and its compliance footer is set.
- [ ] `AC-F042-2` Company ownership is claimed at enrolment; other campaigns see a warning and cannot enrol that company.
- [ ] `AC-F042-3` Do-not-contact domains can be imported from a CSV (and from an optional CRM adapter).
- [ ] `AC-F042-4` Pausing a campaign pauses every enrolment without losing position.

- Data: `campaigns`, `company_claims`, `dnc_domains`
- Screens: Campaigns

Testing: Integration on claims and launch checks.

### F-043 Results and analytics

Phase P2, priority must. Depends on: F-042, F-030. Built by: T-054.

Reply and positive-reply rates by persona, angle, step, mailbox and model, plus the share of drafts sent unedited.

- Story: As a founder, I see which persona and angle get positive replies.

Acceptance criteria:

- [ ] `AC-F043-1` Results are computed from events, never from open tracking.
- [ ] `AC-F043-2` Machine-labelled tracking events are excluded by default.
- [ ] `AC-F043-3` Each chart links to the underlying threads.

- Screens: Results
- API: `GET /v1/results`

Testing: Integration with seeded events.

## E7 Tracking and deliverability

### F-044 Microsoft 365 adapter

Withdrawn by CR-146: Google Workspace is the focus, with SMTP and IMAP for any other host. Built by T-056 and removed; the criteria below no longer apply.

Phase P3, priority must. Depends on: F-021, F-025. Built by: T-056.

Send through Graph and read changes with subscriptions and delta queries, renewing before expiry and handling lifecycle warnings.

- Story: As a Microsoft 365 user, I connect and work exactly like Gmail users.

Acceptance criteria:

- [ ] `AC-F044-1` Replies use Graph's reply action in-thread.
- [ ] `AC-F044-2` Subscriptions renew every GRAPH_SUBSCRIPTION_RENEW_HOURS; reauthorizationRequired, subscriptionRemoved and missed trigger the right recovery.
- [ ] `AC-F044-3` Webhook validation tokens and clientState are verified.
- [ ] `AC-F044-4` The adapter passes the shared mailbox contract suite against the fake Graph server.

Testing: Contract suite against fake Graph.

### F-045 Tracking domains

Phase P3, priority should. Depends on: F-022. Built by: T-057, T-060.

Branded tracking subdomains added as Cloudflare for SaaS custom hostnames, routed to the API Worker.

- Story: As an admin, links in my emails use my own domain.

Acceptance criteria:

- [ ] `AC-F045-1` Adding a tracking domain creates a custom hostname and shows the CNAME to add, then Pending and Active.
- [ ] `AC-F045-2` Unknown hosts are refused; the root path redirects to the company website; robots.txt disallows crawling.
- [ ] `AC-F045-3` A daily check pauses tracking for new emails if the CNAME or certificate breaks.

- Cloudflare: Cloudflare for SaaS
- Data: `tracking_domains`
- Screens: Settings: tracking domains

Testing: Integration with a fake Cloudflare API.

### F-046 Link and open tracking

Phase P3, priority should. Depends on: F-045, F-024. Built by: T-058.

Optional click and open tracking per campaign, step and link, off by default, never for blocked regions.

- Story: As a user, I choose where to track and can see clicks by people.

Acceptance criteria:

- [ ] `AC-F046-1` Links are rewritten to signed tokens; destinations are stored server-side, so the host is never an open redirect.
- [ ] `AC-F046-2` The open image is only added to steps with an HTML part and tracking on, never for TRACKING_BLOCKED_COUNTRIES.
- [ ] `AC-F046-3` IP addresses are truncated before storage and events expire after TRACKING_RETENTION_DAYS.

- Emits: `tracking.open_recorded`, `tracking.click_recorded`
- Feature flag: `tracking`

Testing: Integration; open-redirect attempts must fail.

### F-047 Machine versus person classification

Phase P3, priority should. Depends on: F-046. Built by: T-059.

Label each open and click as Machine, Likely a person or A person from network, timing and request signals.

- Story: As a user, automations react only to real people.

Acceptance criteria:

- [ ] `AC-F047-1` Signals come from a versioned data file of relay networks, vendor networks and scanner user agents.
- [ ] `AC-F047-2` Only events labelled A person can trigger automations; reports show people by default.
- [ ] `AC-F047-3` A reply upgrades that message's earlier opens to A person.

- Emits: `tracking.classified`

Testing: Unit tests on labelled request fixtures.

## E8 Integrations and agents

### F-048 Outgoing webhooks and public API

Phase P3, priority must. Depends on: F-005, F-007. Built by: T-061, T-062.

Signed outgoing webhooks with delivery logs and replay, workspace API keys, and the published OpenAPI file.

- Story: As a developer, I subscribe to reply.classified and receive it reliably with a signature I can verify.

Acceptance criteria:

- [ ] `AC-F048-1` Each delivery carries an event id, HMAC-SHA256 signature over timestamp and body, and retries for up to WEBHOOK_OUT_MAX_HOURS.
- [ ] `AC-F048-2` Admins see delivery logs and replay any delivery.
- [ ] `AC-F048-3` API keys are scoped to one workspace and role, shown once, and stored hashed.
- [ ] `AC-F048-4` Withdrawn by CR-147. The HubSpot adapter is optional, off by default, and syncs companies, contacts and a deal on interested replies.

- Emits: `webhook.delivered`, `webhook.failed`
- Data: `webhook_endpoints`, `webhook_deliveries`, `api_keys`
- Screens: Settings: webhooks, API keys

Testing: Integration with a fake receiver.

### F-049 MCP endpoint

Phase P3, priority should. Depends on: F-011, F-028, F-030. Built by: T-004, T-063.

The BuildBase agent stack served from the API Worker at /mcp, with outreach tools that act as the granting user.

- Story: As a user, I connect Claude to my workspace and ask it to find threads, draft replies or queue sends for approval.

Acceptance criteria:

- [ ] `AC-F049-1` Agent sign-in, consent, client registration and token refresh come from BuildBase's agent stack.
- [ ] `AC-F049-2` Built-in tools are limited to read-only plus the outreach tools defined in apps/api/src/mcp/tools.
- [ ] `AC-F049-3` Send tools respect the workspace autonomy level; nothing bypasses approval.
- [ ] `AC-F049-4` Requests are rate limited per user with Cloudflare's rate limiting binding.

- BuildBase: MCP agent stack
- API: `/mcp`, `/.well-known/*`

Testing: Integration with an MCP client harness.

## E9 Hosting and operations

### F-050 Hosted mode

Phase P3, priority must. Depends on: F-012, F-026. Built by: T-064.

Plans, credits and quotas from BuildBase; credits reserved and settled for research and AI drafting; plan-gated features.

- Story: As our hosted customer, I sign up, pick a plan and pay only for what I use.

Acceptance criteria:

- [ ] `AC-F050-1` Research runs and drafting reserve credits before work and settle after; insufficient credits pause with a clear message.
- [ ] `AC-F050-2` Mailbox and tracking-domain counts are enforced through BuildBase quotas.
- [ ] `AC-F050-3` Feature flags gate autopilot, MCP write tools and tracking per plan.
- [ ] `AC-F050-4` Self-hosted mode turns billing off without code changes.

- BuildBase: Billing, Credits, Quotas, Feature flags

Testing: Integration with fake BuildBase billing.

### F-051 Self-host deployment

Phase P3, priority must. Depends on: F-009. Built by: T-066, T-075.

Deploy button, a setup script that creates every Cloudflare resource, migrations on deploy and the self-hosting guide.

- Story: As a self-hoster, I go from a fresh Cloudflare account to a working instance by following the README.

Acceptance criteria:

- [ ] `AC-F051-1` The setup script creates D1, R2, KV, Queues, Workflows, Durable Object namespaces, Vectorize and AI Gateway, and prints what it did.
- [ ] `AC-F051-2` Deploys apply pending migrations before switching traffic.
- [ ] `AC-F051-3` The guide covers BuildBase and Google app setup, domains, tracking domains and upgrades.
- [ ] `AC-F051-4` A person new to the project completes it in under 60 minutes (gate test).

Testing: Scripted deploy to a scratch account in the gate.

### F-052 Data rights

Phase P3, priority must. Depends on: F-023, F-025. Built by: T-065.

Export a workspace's data and delete a person everywhere on request.

- Story: As an admin, I answer a deletion request in one action.

Acceptance criteria:

- [ ] `AC-F052-1` Export produces a zip in R2 with every table for the workspace and a manifest.
- [ ] `AC-F052-2` Delete-person removes the contact, messages, evidence, tracking and drafts across the workspace and keeps only the suppression hash.
- [ ] `AC-F052-3` Both actions are audited and require a recent sign-in.

- API: `POST /v1/exports`, `POST /v1/people/delete`

Testing: Integration; verify nothing remains.

### F-053 Backups and restore

Phase P3, priority must. Depends on: F-051. Built by: T-067.

D1 point-in-time restore, R2 object versioning, rebuilding the search index after restore, and a tested restore guide.

- Story: As a self-hoster, I can recover from a bad migration or deletion.

Acceptance criteria:

- [ ] `AC-F053-1` The guide restores D1 to a point in time and rebuilds FTS5 indexes.
- [ ] `AC-F053-2` R2 versioning is enabled by the setup script.
- [ ] `AC-F053-3` The restore drill is run and timed in the G3 gate.

Testing: Restore drill in the gate.

### F-054 Project site and docs

Phase P3, priority should. Depends on: F-014. Built by: T-074, T-068.

Astro site with one landing page and the legal pages, all static (CR-190; the docs and the changelog are read in the repository).

- Story: As a newcomer, I learn what the product does and read its terms, and find the way to the app and the self-hosting guide.

Acceptance criteria:

- [ ] `AC-F054-1` The site builds to static files and uses @ce/ui tokens and fonts.
- [ ] `AC-F054-2` The legal pages are generated from docs/legal/ so they ship with code changes.
- [ ] `AC-F054-3` No outside scripts, fonts or analytics are loaded.

Testing: Build check and link checker.

## E10 Design system and app shell

### F-014 Design system package

Phase P0, priority must. Depends on: F-001. Built by: T-017.

@ce/ui: the Cold Email System tokens (light and dark), self-hosted Hanken Grotesk and Newsreader, and nine React components.

- Story: As a developer, I build screens only from tokens and components, and they match the design system.

Acceptance criteria:

- [ ] `AC-F014-1` tokens.css is generated from the design system tokens.json and switches with the light and dark theme.
- [ ] `AC-F014-2` Fonts are bundled as woff2 files in the package; no request leaves the deployment for fonts.
- [ ] `AC-F014-3` Button, Field, StatusChip, FilterPill, NavItem, Evidence, Letter, Notice and DataTable exist with the documented variants.
- [ ] `AC-F014-4` Every component meets 4.5:1 text contrast, 3:1 control edges, a visible focus ring and, where interactive, targets of at least 44px on a touch screen and 24px with a mouse (WCAG 2.5.8; amended by CR-135 for compact density).

- Screens: UI gallery route in development builds

Testing: Component tests; axe accessibility checks; visual snapshots in both themes.

### F-015 Static app shell

Phase P0, priority must. Depends on: F-011, F-014. Built by: T-019, T-071, T-072.

The Vite single-page app based on BuildBase's admin-dashboard example, restyled with @ce/ui, built to static files.

- Story: As a user, I land in a fast app with my workspace, navigation and account screens.

Acceptance criteria:

- [ ] `AC-F015-1` `pnpm --filter app build` produces only static files; any route reloads correctly through SPA fallback.
- [ ] `AC-F015-2` The app reads /config.json at startup and has no deployment values baked into the build.
- [ ] `AC-F015-3` Unauthenticated routes redirect to BuildBase sign-in and return to the original page.
- [ ] `AC-F015-4` Account, security, members, plan and notification preferences open BuildBase's pre-built screens.
- [ ] `AC-F015-5` Navigation matches the design: Inbox, Review, Companies, Campaigns, Personas, Mailboxes, Results (CR-123: Home first, Sequences after Campaigns and Offers after Personas, approved by the owner; CR-155: in groups, with Sending domains and Do not contact, chosen by the owner).

- BuildBase: React SDK, Pre-built UI
- Cloudflare: Workers static assets
- Screens: App shell, Workspace switcher, Settings

Testing: Playwright: sign in, switch workspace, reload deep link.

### F-016 Typed API client

Phase P0, priority must. Depends on: F-007. Built by: T-018.

@ce/client generated from the OpenAPI file, with React Query hooks and typed errors.

- Story: As a developer, I call the API from the app with types and never write fetch by hand.

Acceptance criteria:

- [ ] `AC-F016-1` The client regenerates from openapi.json with one command and `pnpm verify` fails if it is stale.
- [ ] `AC-F016-2` Every hook exposes loading, error and data states and maps AppError codes to typed errors.
- [ ] `AC-F016-3` Requests send credentials and the correlation id header.

Testing: Unit tests against a mocked server.
