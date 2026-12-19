# coldmailer: full codebase review

18 December 2026 · branch `main` at `71564c0` · 41 reviewer agents, read-only, no code changed

## How this was done

Round 1 used 15 role reviewers: UI, UX, frontend, user flows, personas/product, accessibility, two backend reviewers, system architecture, database design, security, integrations, code review and best practices, QA, and deliverability/compliance. Round 2 used 26 deep dives, one per feature area (inbound sync, triage/drafting, approvals, sequence engine, send/pacing, campaigns, research, import, accounts, tracking, suppression, webhooks, MCP/agents, auth, HTTP/API keys, DNS/domains, AI models, inbox UI, campaign UI, settings UI, setup/mailboxes UI, review/companies UI, core libraries, test fakes, deploy/ops docs, i18n/dates/site). Round 2 was told what round 1 had already found, so it would look for new problems.

Each finding cites file:line. The four most serious ones were checked by hand against the code and hold up (marked ✔). The rest were checked by the reviewer that reported them but not checked again. Treat "confidence: low/medium" items as leads.

**What's good.** The reviewers kept saying this. Tenant scoping through `ScopedRepository` was consistent everywhere they looked. Migrations are locked and have not drifted. The AGENTS.md "Never" rules are followed well: no `any`, no lint-disables, no provider SDKs outside adapters. Unsubscribe tokens, click-redirect safety, webhook signing and API-key hashing are sound. Every acceptance criterion has a test named after it. Send-window and time-zone math passed DST checks.

**What's weak.** The happy paths are solid. The serious problems sit in recovery and edge paths: retries, races, stuck states, and D1's 100-parameter limit. Several compliance guarantees exist only in the docs. The app also has data-loss and silent-failure bugs.

---

## 1. Fix first: can send wrong email, break compliance, or stop the system

### Sending the wrong thing, or sending twice
1. **✔ CRITICAL: "Ask for a rewrite" also approves and sends the unedited draft.** `TextDialog`'s `<form>` renders inside the composer `<form>`. React passes the submit up through the portal, so the composer's submit runs `approve(null)`. `apps/app/src/routes/inbox/components/draft-editor.tsx:100-108,203,233`, `text-dialog.tsx:62`. Fix: `stopPropagation` in TextDialog, or render the dialogs outside the form. Add a test that a `needs_approval` rewrite never calls approve.
2. **Graph can send the same email twice.** The Sent Items lookup after the POST is not caught. If it fails, the send counts as failed and is retried. `packages/adapters/src/mail/graph/send.ts:53-60`.
3. **Ambiguous provider failures are resent.** A timeout after DATA or POST is marked retryable, and the retry sends again. `apps/api/src/features/send/send.ts:221-235`.
4. **Approved replies get stuck for good.** Drafting updates check only `id+version`, not status. A rewrite, redraft, outdate or settle can overwrite an approved draft. The approval is then stranded, and the unique live-approval index blocks every later approve. A new inbound message during the undo window leaves the draft stuck in `drafting`. `drafting/store.ts:120`, `drafting/draft.ts:86-90,190-197`, `approval/send-reply.ts:102-139`, `approval/hold/release.ts:60-83`.
5. **Archiving a campaign doesn't stop sending right away.** The engine reads `campaignOfSequence`, which drops archived campaigns, so wakes go on to send, sometimes without the campaign footer. The archive stopper and launch waker also act on a newer campaign's enrolments once the sequence is reused. `sequences/campaign.ts:51-62`, `engine.ts:281-284`, `campaigns/handlers.ts:51-63`.
6. **Pacing breaks spacing and caps.** Held slots never expire, so waiting enrolments all fire together when the window opens. Caps count UTC days, so a Pacific mailbox can send about 1.5× its cap in one working day. The ramp counts calendar days from the first reservation. `objects/mailbox-coordinator/pacing/slots.ts:19-37,139-149`.
7. **Replies drop Cc, ignore Reply-To, and can reply to an auto-responder.** `approval/send-reply.ts:82`, `inbound/parse.ts:69`, `approval/start.ts:40`.
8. **The campaign's offer and persona version are ignored when angles are written.** First emails can pitch a different offer from the replies. `angles/research-step.ts:80`, `campaigns/enrol.ts:24-38`.
9. **`set_thread_intent` (MCP) can restart follow-ups.** An agent labelling a reply "auto_reply" resumes held enrolments, which makes this a prompt-injection path. The label is also stored as a human label. `mcp/tools/decisions-workspace.ts:54`, `inbox/intent.ts:70-120`.

### Compliance and legal
10. **The compliance footer is checked only at launch and enrolment, not at send.** A footer cleared later means mail goes out with no postal address or opt-out. `sequences/engine.ts:126`, `campaigns/definitions.ts:199`.
11. **The footer counts toward the first-email lint at send time but not in review.** Approved emails then fail `lint_failed`, which is a permanent stop. Any URL in the opt-out line blocks every first email. `send/compose.ts:48-55`, `angles/check/checker.ts:120-152`.
12. **Nothing in code stops staging from emailing real prospects.** There is no environment flag and no recipient allowlist. `send/send.ts:111-147`.
13. **Do-not-contact matches exact hosts only, and only the address's domain.** Subdomains get through, and so do people at listed companies who mail from another domain. The CRM import also stops silently at 1,000 domains. `campaigns/store.ts:127-136`, `sequences/enrol.ts:134`, `crm/dnc.ts:24`.
14. **5.7.x policy bounces suppress recipients permanently, across all tenants.** DSN recipients are also not matched against who was actually mailed, so a crafted report can suppress any address. `inbound/dsn.ts:81-98,119-124`.
15. **Unsubscribe gaps.** A "stop" reply suppresses the From address, not the address we mailed. Mailto unsubscribes that carry `Auto-Submitted` are treated as auto-replies. Contact finding re-adds suppressed people. `triage/triage.ts:133-145`, `triage/rules.ts:41-45`, `contacts/find/save.ts:126-160`.
16. **Following the self-hosting docs breaks unsubscribe links.** `docs/self-hosting/domains.md` step 7 says to turn off workers.dev. Enrolments also keep their old `baseUrl`. Disconnecting the SaaS zone 404s every `/u/` link. `tracking-domains/router.ts:100-116`.
17. **The workspace export gives admins private-mailbox content,** which AC-F013-4 forbids. `data-rights/export.ts:24-28,118-127`.
18. **Data-rights erase deletes too much:** whole threads where the person was only CC'd, and introductions matched by first name across the workspace. `data-rights/erase.ts:86-90`, `person.ts:79-131`.
19. **Lowering tracking retention doesn't purge already-stored data.** `tracking/record.ts:59`, `retention.ts:32-46`.
20. **The AI Gateway is created with `collect_logs: true`,** so prompts containing email bodies are stored where erase can't reach them. `scripts/setup-cloudflare/cloudflare.mjs`.

### System stalls with no alert
21. **✔ The outbox sweep can stall forever.** `markDispatched` binds up to 100 ids plus scope parameters, which is over D1's 100-parameter limit, so the same page is re-sent every minute. `apps/api/src/events/dispatcher.ts:77-93`. Use `inJsonList`. The same overflow occurs in the research evidence insert (9+ snippets), the review queue (50 companies), the campaign pool (17+ mailboxes), event retention, and tracked links (17+). Local D1 doesn't enforce the limit, so tests miss it.
22. **A failed coordinator alarm is never re-armed,** so polled mailboxes stop syncing and refreshing. `objects/mailbox-coordinator/index.ts:192-221`.
23. **✔ Reconnecting an SMTP mailbox stops it for good.** `coordinate()` calls `stub.stop()`, which sets the pacer to stopped, and nothing clears it. `features/mailboxes/connect.ts:249-254`, `objects/mailbox-coordinator/index.ts:132-138`.
24. **The OAuth callback revokes the new token on any connect failure.** That can kill an existing working mailbox's grant. `mailboxes/oauth/callback.ts:119-133`.
25. **Inbound gaps miss replies, so follow-ups keep going to people who replied.** Gmail and IMAP drop replies that were archived, filtered or sent to spam before fetch. Graph only reads Inbox and Sent. One poison message stops a mailbox's sync. One oversized batch stalls it. Sync failures never show in mailbox health. `gmail/messages.ts:14-28`, `inbound/sync.ts:65-111`, `catch-up.ts:103-115`.
26. **Things that get stuck with nothing to recover them:** research runs stuck "running", dead sequence Workflows, stuck sends never reconciled, approval-hold retries every 10 s forever, reminder rows that keep failing. `workflows/research/start.ts:85-104`, `workflows/sequence/index.ts:27-34`, `send/stuck.ts`, `approval/hold/alarm.ts:86-96`.
27. **The webhook retry drops on any DB error. One slow customer endpoint blocks the shared queues, and nothing auto-disables it.** `webhooks-out/retries.ts:35-45`, `fanout.ts:47-56`.
28. **Cron jobs run one after another in one invocation, starting with an unbounded outbox loop. The alerts go through the same pipeline they watch.** `cron/index.ts`, `observability/alerts.ts`.

### Product promises that are not built
29. **Three triage actions have no handler:** `follow_up`, `close_contact` and `create_referral`. Referrals are lost and not-now dates are thrown away. The site advertises referrals. `triage/intents.ts:56-59`.
30. **The voice, memory and scheduling drafting sources are never registered.** There is no booking link and banned phrases are never enforced. `drafting/context/sources.ts`.
31. **Research data is keyed per company, not per persona.** A second persona wipes the first persona's fit and review queue and triggers endless re-research. A robots.txt redirect (apex to www) marks the whole site unreachable. `migrations/0019_fit.sql`, ✔ `workflows/research/fetch/fetcher.ts:44-58` (`redirect: "manual"`, 3xx becomes UNREACHABLE).
32. **The Team member persona can't work a shared inbox.** There is no assignee and no `send_shared`. Data rights, member transfers, sending rules, fit-rejected companies and tracking settings have no UI. Autopilot is advertised but not built. Gates were approved without the real Gmail round trip.
33. **The Anthropic model catalog lists `claude-sonnet-4-5`, which has been retired.** No current Claude model can be picked in the UI. `packages/adapters/src/models/anthropic/manifest.ts:21-26`.
34. **Spend caps don't hold.** Calls with invalid output record 0 tokens. Unpriced models cost $0. Hosted billing meters by provider rather than by whose key paid, so `keySource: "instance"` runs on the operator's key for free. `features/models/run.ts:117-185`, `platform/billing/meter.ts`.

### Security hardening (no critical bypass found)
35. Setup routes change BuildBase credentials and CORS origins without a recent sign-in. `http/routes/setup/access.ts:59-66`.
36. The module-level `inFlight` map shares BuildBase promises across requests, which Workers forbids. `platform/buildbase/sessions.ts:63-71`.
37. There is no request body size limit. Public routes read the whole body before any checks. `http/app.ts`.
38. Address and hostname squatting in hosted mode: SMTP addresses are unverified, MS `/me.mail` is trusted, pending tracking hostnames never expire, and domains have no ownership token.
39. Agents can lift the AI spend cap, clear `mainDomain`, blank the footer, or share a private mailbox through MCP writes. `mcp/tools/decisions-workspace.ts:40-45,109`.
40. The default CORS policy trusts every same-site https origin with credentials, and the session id is returned to page JavaScript.

---

## 2. Medium: worth fixing soon

**Backend logic**
- `commit()` emits events and returns "changed" when 0 rows changed (`sequences/transitions.ts:50-61`).
- An OOO pause ends at UTC midnight. A company stop never expires, and the webmail list has 27 entries.
- A brief DNS failure in the pre-step re-check stops an enrolment. A `mailbox_removed` pause never ends. Mailbox removal overwrites reply and OOO pauses.
- Manual enrol falls back to UTC, and the app pre-fills the operator's time zone.
- Held enrolments resume and re-pause every 6 h, which floods events and uses up checks.
- Stuck detection uses `createdAt`, so every retry looks stuck, and `settle` has no status guard.
- A reply received during the last pre-send checks is missed.
- A/B subject lines aren't validated as templates. One typo stops every first email.
- Active campaigns can be edited into states that would fail launch. Campaigns can use archived items. Manual enrol skips the campaign's pool.
- A newer inbound message (even an OOO) stops a real reply from being drafted. `settle()` can promote a needs_input draft to needs_approval.
- Draft checks miss "49 €"-style prices and bare domains. Prospect text widens the figure allowlist. Page titles and briefs go into the prompt unquoted.
- A `{{` in a prospect's subject makes a reply impossible to send.
- needs_input drafts edited to needs_approval never start reminders.
- Approve accepts stale or rejected-fit angles. Move-back never leads to outreach. A malformed HTML entity crashes research.
- Import: email-derived domains aren't normalised, name-only contacts are duplicated, only UTF-8 is read, archived companies swallow imports.
- HubSpot find-before-create makes duplicates.
- Accounts: questions are read as commitments, a figure-plus-promise sentence loses the promise, suggestion dedupe reads private mailboxes, contact ids are invented in a race.
- Tracking: plain-text URL extraction stores broken destinations (curly quotes, dashes). The archived-workspace sweep orphans Cloudflare hostnames. Step controls are keyed by position across versions. Scanner clicks reach webhooks as "person". Prefetch isn't detected.
- DNS: DMARC ignores organizational-domain fallback and offers to write `p=none` under a strict parent. `mainDomain` is off by default. Reconnect resets `connectedAt`, which reshuffles the per-domain slots. Inconclusive checks wait 24 h. Health hides domain-paused mailboxes. Microsoft DKIM needs CNAMEs, not TXT.
- Webhooks and notifications: retry and reminder rows aren't claimed, so they double-post. Private triage outcomes go to admin webhooks. Relabelling re-sends "interested". A departed owner's notices go nowhere. Escalation can come before the reminder.
- Models: no fallback when a key is missing. A failed usage write throws away a paid answer. Provider-app secret rotation writes the vault before the DB.
- Auth and API: exactly one instance admin, who can't be recovered. A new 24 h service session is created every 60 s. Owner API keys get no permissions. `Idempotency-Key` can't be sent from the app (generator and CORS). Events and dead-letters use a different paging shape. `workspace_not_provisioned` is marked permanent.
- `message_persona_builder` (MCP) fails on every new conversation. Agent-written reply text is stored as the person's edit and skips checks. Grouped tools gate reads behind the writes plan.
- DB: no index on `threads.company_id` or `inbox_threads.company_id`. The account timeline reads full history on every page. The purge leaves instance rows behind. Mailbox balancing breaks past 50 enrolments.

**Frontend and UX**
- An approve failure after an edit is never shown. A workspace switch shows stale data and actions send the old ids. Lists and pickers stop at 50 items.
- No unsaved-changes guard. Rewrite or a version change wipes edits. The version-conflict "Discard" loops. Persona agent drafts overwrite typing.
- One-click destructive actions: removing a do-not-contact domain, reply labels, launching from the campaign page, forgetting keys, account removals.
- The inbox shows triage's clipped text: 4,000 characters, quotes stripped. Line breaks collapse and long URLs overflow. New drafts never appear live.
- Settings show admin controls to Members (only Attributes checks). Tracking can't be turned on anywhere. Domain controls aren't permission-gated. Resume checks read access instead of ownership.
- The campaign wizard hides personas without an offer, so new users loop. Back after the draft is created gives a 409 or a duplicate draft. A teammate's personal mailbox in a pool blocks saves.
- Results: "x% replied" divides by emails, not contacts. Sends and replies are counted on different days, which hides results.
- Calibration shows "still reading" forever. Flagged angles with unknown slots can never be approved. Commitment edits wipe `toAddress` and the figure. "49,90" is parsed as 4990.
- Accessibility: Skeleton loading labels are hidden. Focus is lost on every dialog close, wizard step and busy submit. No page titles. Menu focus contrast is 1.13:1. axe doesn't run WCAG 2.2 rules.
- UI: dialogs have no max-height, so Save goes off-screen on phones. Dark mode flashes on load. Tables stack at 768 px while the shell switches at 834 px. Indeterminate checkboxes look checked.

**Tests, CI and docs**
- Turbo caching plus the CI cache can skip the repo-wide guard tests (dependencies, constants, plan tracking, wrangler parity). Add `$TURBO_ROOT$` inputs.
- Coverage isn't enforced for core or api. The eval floors are met by stand-ins tuned to the eval set. e2e isn't in `verify`, and PRs merged red. CHECKLISTS name commands that don't exist.
- The real e2e harness would fail on staging: no footer precondition, and a paused-before-stopped race. Demo seed data mixes fixed November dates with relative dates.
- Docs: the guide promises an approve undo. Vectorize is provisioned but unused. `data.export` is missing from the BuildBase setup steps. Several routes are missing from permissions.md. The tracking-domain `*/*` route can take over the main website. The D1 "backup before migrate" claim is wrong.

## 3. Low

About 90 smaller items: pluralisation, inconsistent error titles, policy literals (`Math.max(..., 86_400)`, `*_CHARACTERS` limits copied in many places), duplicated helpers and the Cloudflare client written three times, dead code, `as never` casts, CI actions not SHA-pinned, Retry-After ignored, RFC 2047 encoded words not split, the Gmail JWKS refetched on unknown `kid`, missing years in timestamps, a dead 3.4 KB of message keys, "coldmailer" used where the product is "Footnote", and others. The full agent reports have the details. Ask if you want them as an appendix.

## Suggested order

1. Composer rewrite bug (1). Outbox and other D1 parameter overflows (21). Graph double send (2). SMTP reconnect stop (23). Footer checked at send (10, 11). Staging allowlist (12).
2. Draft and approval state guards (4). Campaign archive scoping (5). Pacing slot expiry and day boundary (6). Do-not-contact and suppression gaps (13–15). Bounce classification (14).
3. Recovery sweeps and alarm re-arm (22, 26). Inbound reading gaps and sync health (25). Turbo cache inputs, so the guards actually run.
4. Missing triage handlers and drafting sources (29, 30). Research keyed per persona (31). Model catalog and spend accounting (33, 34).
5. Medium UI and UX items, accessibility, and docs.

Many of these touch files the AGENTS.md task loop doesn't allow editing outside a task, so they probably need change requests in `docs/plan/CHANGE-REQUESTS.md`.
