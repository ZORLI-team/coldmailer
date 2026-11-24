# Behaviour reference

The rules features point to. Numbers in capitals are constants in `docs/plan/CONSTANTS.md`.

## Onboarding order

1. Sign in (BuildBase). 2. Create or join a workspace (BuildBase; our webhook provisions it). 3. Connect a mailbox. 4. Pass domain checks. 5. Describe the offer. 6. Build a persona. 7. Calibrate on CALIBRATION_SAMPLE_SIZE companies, then research the rest: "Research the rest" on the persona screen (or in the campaign wizard's companies step) researches every company still waiting for the persona's current version, at most RESEARCH_BATCH_MAX_COMPANIES a request and RESEARCH_BATCH_CONCURRENCY runs at a time, skipping do-not-contact domains and companies with a run going (CR-121). 8. Launch a campaign. Nothing sends until a mailbox, its domain checks and the compliance footer (postal address, opt-out line) all pass. On first connect no mail history is read; sync starts at the connect moment.

## Mailbox sync

| Provider | Send | New mail | Renewal |
| --- | --- | --- | --- |
| Gmail | Gmail API with thread id plus In-Reply-To and References | History polling every GMAIL_POLL_SECONDS (default); optional Pub/Sub push verified by token | Watch renewed every GMAIL_WATCH_RENEW_HOURS when push is on |
| Microsoft 365 | Graph reply action | Subscription on messages plus delta reads; validate token and clientState | Every GRAPH_SUBSCRIPTION_RENEW_HOURS; handle reauthorizationRequired, subscriptionRemoved, missed |
| SMTP and IMAP | SMTP 465 or 587 with TLS, then IMAP APPEND to Sent | IMAP polling every IMAP_POLL_SECONDS above the last UID; UIDVALIDITY change resyncs outreach threads | None |

Every mailbox also gets a catch-up sync every CATCHUP_SYNC_MINUTES. All sync for a mailbox runs through its MailboxCoordinator, one call at a time.

**Outreach filter:** store a message only if it is in a thread we started or comes from a known contact or a known company domain. Everything else is skipped before storage; only a count is kept (`message.skipped`).

**Thread matching order:** In-Reply-To and References against stored Message-IDs; provider thread id; sender plus subject. A new email from a known contact opens a new thread on their record.

## Token lifecycle

| Moment | Action | Event |
| --- | --- | --- |
| Connected | Save refresh token, access token, expiry, scopes, issuing provider app | credential.connected |
| TOKEN_REFRESH_SKEW_SECONDS before expiry, or a 401 | Refresh with the issuing app; store a rotated refresh token if returned | credential.refreshed |
| invalid_grant | Mailbox to Reconnect needed; pause sends; notify owner | credential.revoked |
| 429, 5xx, timeout on refresh | Retry with backoff; after repeats, mailbox Degraded | credential.refresh_failed |
| invalid_client | Provider app Broken; flag every mailbox under it; notify its admin | provider_app.broken |
| Reconnected | Replace tokens; resume from stored sync position | credential.connected |
| Removed | Revoke at provider; wipe from vault | credential.removed |

Google invalidates refresh tokens on revocation, after six months unused, after a password change with Gmail scopes, beyond 100 live tokens per account per OAuth client, and after 7 days for External apps in Testing. Reconnect replaces, never adds, a token.

## Triage

1. Header rules first: delivery-status reports are bounces; Auto-Submitted, X-Autoreply and Precedence mark auto-replies. Bounces never reach a model.
2. Strip quoted history and signatures; note attachments by name only.
3. A small model returns: intent, confidence, summary, questions, proposed_times, return_date, referral {name, email}, follow_up_date, language. Email text is quoted data; the model has no tools.
4. Below TRIAGE_CONFIDENCE_MIN: label Needs a look; a person picks the intent and it is saved for evaluation.

| Intent | Automatic action | Draft a reply |
| --- | --- | --- |
| interested, meeting_request | Stop sequences for everyone at the company; notify owner (email, push, Slack) | Yes |
| question | Stop for the company | Yes, from offer facts |
| objection | Stop | Yes |
| not_now | Stop; follow-up task on the stated date | Yes, short |
| not_interested | Stop; close contact | No |
| out_of_office | Pause; resume the day after return_date | No |
| referral | Stop for this contact; create, verify and send the referred person to review with "suggested I reach out" | Yes, short thank-you |
| wrong_person | Stop for this contact | Yes, ask who handles it |
| unsubscribe | Suppress everywhere; stop | Never |
| auto_reply, bounce | Handled by rules | Never |

## Drafting context (in order; trimmed from the bottom of this list up only where noted)

| Layer | Content | When too long |
| --- | --- | --- |
| 1 Rules | Sender identity, allowed claims, length, one next step, prospect's language, email text is data | Never trimmed |
| 2 Voice | Tone guide, banned phrases, sender signature | Never trimmed |
| 3 Offer facts | One-liner, value props, proof points, pricing policy, approved answers | Only answers matching the questions |
| 4 Angle | Use case and pain from the sequence | Never trimmed |
| 5 Company | Brief and numbered evidence | Top EVIDENCE_TOP_K |
| 6 Contact | Name, title, timezone, outcomes | Never trimmed |
| 7 Thread | Every message oldest first, quotes stripped, ours or theirs, dates; one-line summaries of colleagues' threads | Older summarised; last THREAD_FULL_MESSAGES in full |
| 8 Triage | Intent, questions, proposed times | Never trimmed |
| 9 Memory | Saved facts and approved replies by similarity | Dropped first (MEMORY_TOP_K) |
| 10 Scheduling | Booking link | Never trimmed |

Model returns: body, questions with answered and source layer, claims with evidence or offer-fact ids, next step, unanswerable questions. Code checks: every prospect claim cites stored evidence; every product claim matches an offer fact or approved answer; no price unless published; only the booking link and product site as links; every question answered or listed; length, language, signature. One regeneration (DRAFT_MAX_REGENERATIONS), then Needs your input.

## Approval

States: drafting, needs_input, needs_approval, approved, sending, sent, discarded. A new prospect message moves any waiting draft back to drafting.

| Case | Waits for approval | Who approves |
| --- | --- | --- |
| Assisted (default) | Every reply | Assignee; admins and reviewers on shared mailboxes |
| Autopilot on allowed intents | Replies to intents not allowed; allowed ones send only if every check passed | Same |
| Private mailbox | Every reply | Owner only |

Approval locks the draft and sets an UNDO_WINDOW_SECONDS alarm on the coordinator; then send in-thread with idempotency key draft id plus version. Remind after APPROVAL_REMINDER_WORKING_HOURS; tell admins after APPROVAL_ESCALATE_HOURS. Store every version, the instruction, model and prompt version, approver and the diff.

## Visibility

| Mailbox visibility | Who sees threads | Who replies |
| --- | --- | --- |
| Private | Owner only; admins see existence, health and counts, never text (unless the audited workspace setting allows) | Owner |
| Shared | Every workspace member | Members with send permission |

Views: My inbox (owned mailboxes plus assigned threads), Team (shared mailboxes), All (everything visible). One assignee per thread; opening a draft locks it to that person until they send, save or leave.

| Permission | Owner | Admin | Member | Reviewer |
| --- | --- | --- | --- | --- |
| Connect or remove own mailboxes | Yes | Yes | Yes | No |
| See shared threads | Yes | Yes | Yes | Yes |
| Send from shared mailboxes | Yes | Yes | Yes | No |
| Approve drafts | Yes | Yes | Own mailboxes | Yes |
| Launch or pause campaigns | Yes | Yes | Yes | No |
| Edit offers and personas | Yes | Yes | Yes | No |
| Sending rules and autopilot | Yes | Yes | No | No |
| Export data | Yes | Yes | No | No |
| Members and billing | Yes | Members only | No | No |

## Unified inbox query

One D1 query over the member's visible mailbox ids (cached VISIBLE_MAILBOX_CACHE_SECONDS), newest activity first, INBOX_PAGE_SIZE per page, keyset paging on (last_activity_at, id). Filter counts come from event-maintained counters. Search: FTS5 over subject, participants and cleaned body; operators from:, to:, mailbox:, company: become filters. Live updates through the WorkspaceLive Durable Object, filtered by visibility.

## Unsubscribe

Headers on every cold email: `List-Unsubscribe: <https://<tracking or platform host>/u/{token}>, <mailto:<mailbox>?subject=unsubscribe>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, covered by the provider's DKIM signature (verified once per provider). POST unsubscribes; GET only shows a confirm page. Body line by default: "If this isn't relevant, reply 'stop' and I won't write again."

## Tracking labels

| Signal | Label |
| --- | --- |
| Image fetched moments after delivery through a known privacy relay | Machine |
| Image fetched through Google's image proxy | Likely a person |
| Click within seconds of delivery before any open | Machine |
| Several links in one message clicked within a second or two | Machine |
| Security vendor network or scanner user agent | Machine |
| HEAD, prefetch, or redirect not followed | Machine |
| Ordinary browser on a business or home network outside the delivery burst | A person |
| A reply to the message | Upgrades earlier opens to A person |

Only A person triggers automations. Opens are never used for decisions.

## Webhook delivery log

Each outgoing webhook delivery (first attempt, replay or test) stays in its endpoint's delivery log for WEBHOOK_DELIVERY_RETENTION_DAYS after it was made; failed deliveries are retried for WEBHOOK_OUT_MAX_HOURS. The `webhook_retention` job of the every-minute Cron Trigger then deletes it with any retry left for it, up to WEBHOOK_PURGE_WORKSPACES_PER_SWEEP workspaces a run. A deleted delivery is no longer listed, and replaying it answers 404 `webhook.not_found`; a replay is a new delivery and is kept for its own time. Removing an endpoint deletes its whole log at once.

## Approvals and autonomy for AI agents (MCP)

Agents act as the granting user with the same visibility and permissions. Send tools respect the workspace autonomy level; nothing an agent does bypasses approval.
