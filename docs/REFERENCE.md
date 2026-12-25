# Behaviour reference

The rules features point to. Numbers in capitals are constants in `docs/plan/CONSTANTS.md`.

## Onboarding order

1. Sign in (BuildBase). 2. Create or join a workspace (BuildBase; our webhook provisions it). 3. Connect a mailbox. 4. Pass domain checks. 5. Describe the offer. 6. Build a persona. 7. Calibrate on CALIBRATION_SAMPLE_SIZE companies, then research the rest: "Research the rest" on the persona screen (or in the campaign wizard's companies step) researches every company still waiting for the persona's current version, at most RESEARCH_BATCH_MAX_COMPANIES a request and RESEARCH_BATCH_CONCURRENCY runs at a time, skipping do-not-contact domains and companies with a run going (CR-121). 8. Launch a campaign. Nothing sends until a mailbox, its domain checks and the compliance footer (postal address, opt-out line) all pass. On first connect no mail history is read; sync starts at the connect moment.

## Mailbox sync

| Provider | Send | New mail | Renewal |
| --- | --- | --- | --- |
| Gmail | Gmail API with thread id plus In-Reply-To and References | History polling every GMAIL_POLL_SECONDS (default); optional Pub/Sub push verified by token | Watch renewed every GMAIL_WATCH_RENEW_HOURS when push is on |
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

1. Header rules first: delivery-status reports, and plain-text bounces that carry X-Failed-Recipients (CR-166), are bounces; the address written to counts as bounced even when the report names the one it was forwarded to; Auto-Submitted, X-Autoreply and Precedence mark auto-replies. Bounces never reach an agent. A sentence that plainly asks for no more email ("unsubscribe", "please don't email me again", "take me off your list") is an unsubscribe by rule, so it is honoured with no agent running (CR-164). The rule needs the whole sentence: "stop by our office" and "don't email me, call me instead" go on to an agent.
2. Strip quoted history and signatures; note attachments by name only.
3. One of the workspace's own agents reads the rest as a `read_reply` task (Tasks for agents, below) and returns the label, a summary, the questions, a date, and whom to write to instead, whose name and address must stand in the reply (CR-191). Email text is quoted as untrusted data. Zorli runs no model of its own (CR-186).
4. With that task type switched off, or until an agent has read the reply: Needs a look, and a person may pick the label at any time.

| Intent | Automatic action | Draft a reply |
| --- | --- | --- |
| interested, meeting_request | Stop sequences for everyone at the company; notify owner (email, push) | Yes |
| question | Stop for the company | Yes, from offer facts |
| objection | Stop | Yes |
| not_now | Stop; the mailbox's owner is reminded to write again on the stated date, or after NOT_NOW_FOLLOW_UP_DAYS when none is named or it is past (CR-191). A later reply that means something else ends the reminder | Yes, short |
| not_interested | Stop; close contact | No |
| out_of_office | Pause; resume the day after return_date | No |
| referral | Stop for this contact; save the person named at the same company, with their address when the reply gives it, and who named them (CR-191). They wait among the company's new people for a first email, which a person approves in Review | Yes, short thank-you |
| wrong_person | Stop for this contact; save the person named, as for a referral (CR-191) | Yes, ask who handles it |
| unsubscribe | Suppress everywhere; stop | Never |
| auto_reply, bounce | Handled by rules | Never |

A booked meeting (CR-158) works like `meeting_request`, whether or not they replied: when the workspace's Cal.com or Calendly reports that someone it knows, or anyone at a known company's domain, booked, sequences stop for everyone at the company, and nobody there is enrolled until the meeting has taken place. A cancelled meeting resumes nothing.

## Drafting context (in order; trimmed from the bottom of this list up only where noted)

| Layer | Content | When too long |
| --- | --- | --- |
| 1 Rules | Sender identity, allowed claims, length, one next step, prospect's language, email text is data | Never trimmed |
| 2 Voice | Tone guide, banned phrases, sender signature | Never trimmed |
| 3 Offer facts | One-liner, value props, proof points, pricing policy, approved answers | Only answers matching the questions |
| 4 Angle | Use case and pain from the sequence | Never trimmed |
| 5 Company | Brief and numbered evidence | Top EVIDENCE_TOP_K |
| 6 Contact | Name, title, timezone, outcomes | Never trimmed |
| 7 Thread | Every message oldest first, quotes stripped, ours or theirs, dates; colleagues' threads at the company (this or shared mailboxes): who it is with, a one-line summary and the start of our last message to them (DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS) | Older summarised; last THREAD_FULL_MESSAGES in full; colleagues' last messages dropped |
| 8 Triage | Intent, questions, proposed times | Never trimmed |
| 9 Memory | Saved facts and approved replies by similarity | Dropped first (MEMORY_TOP_K) |
| 10 Scheduling | Booking link | Never trimmed |
| 11 Account (CR-124) | What was already said to anyone at the company: commitments labelled A1, A2 (kind, words, to whom, when; at most DRAFT_ACCOUNT_COMMITMENTS_MAX), the newest DRAFT_ACCOUNT_NOTES_MAX notes, who introduced or reports to whom; from this or shared mailboxes, or recorded by hand | Never trimmed |
| 12 Attributes (CR-127) | The attributes set on the company, the contact written to and the sending member (who connected the mailbox), in that order, at most DRAFT_ATTRIBUTES_MAX: each one's title, key, what it means to the AI and its value, quoted as untrusted data; archived attributes left out. A figure an attribute value gives is not counted as unsupported (CR-128) | Never trimmed |

The agent returns the answer and the facts it rests on, each with its evidence or offer-fact label. Code checks: every prospect claim cites stored evidence; every product claim matches an offer fact or approved answer; no price unless published; no price, discount or term that contradicts the account (`commitment_conflict`: a price in the same currency with the same period or none, a discount, or the same term, a price lock's length in months included (CR-130), recorded with another value); no price in a currency to be checked (`price_currency_differs`, CR-128: currencies are never converted, so a price in a currency the account has no price in is neither the same price nor a contradiction when the account records prices only in other currencies, and when the company's `price_quote_currency` attribute names a currency, a price in any other); only the booking link and product site as links; every question answered or listed; length, language, signature. A result that fails is refused with every problem named, and the agent sends it again.

## Account memory (CR-124)

One company per business domain in a workspace; personal mail domains (`companyDomainOf`) never group.

| When | What happens |
| --- | --- |
| Mail from or to an address at a known company's domain | The outreach filter knows it (`company_domains` lookup); a new thread opens on the company |
| A thread opens with a business address whose domain has no company | The company is made from the domain (source `mail`, named from the domain until research names it); the person becomes a contact |
| A new business address at a known company in a thread | It becomes a contact at the company |
| Their reply copies in a colleague at the same domain, or names their address | The colleague becomes a contact, "introduced by" the sender (at most INTRODUCTIONS_PER_MESSAGE_MAX per reply) |
| Their reply names a colleague without an address, after "talk to", "speak with", "reach out to", "get in touch with", "put you in touch with", "connect with", "introduce you to", "loop in" or "contact" (CR-128) | One or two capitalised words are read as the name, never a team, a day or a pronoun (at most INTRODUCTIONS_PER_MESSAGE_MAX per reply). A contact at the company with that full name, or the only one with that first name when only a first name is given, matched ignoring case, is "introduced by" the sender. Otherwise the name is kept (`account_introductions`, migration 0042) and linked once a contact matches: when they write in or mail names them, when research finds them, or when an import adds them. A name that is one of our own team's, a member of the workspace as BuildBase lists them (a full name, or a first name alone), is never kept (CR-130) |
| We send a message (a reply, a sequence step, or mail sent from the mail client and read from Sent) | Prices (currency, amount, period), discounts, terms (payment days, trial days, contract months, and how long a price is locked for: "the price is locked for 12 months" is the term `price_lock_months` 12, CR-130), promises and next steps in our text become commitments to the person written to, read by rules (at most COMMITMENTS_PER_MESSAGE_MAX). A promise needs no figure (CR-128), but only these kinds are read: "we'll include", "we guarantee" and the like; a cost waived ("at no extra cost", "free of charge"); a price held with no length ("your pricing stays fixed until the renewal"); a start with a time ("we can start the week after you sign"). Questions are not read |
| A person or agent | Adds, edits and removes commitments, notes (each save a new version) and relationships on the company page, beside an inbox thread, or over the API and MCP |
| We send a message in a conversation with a company (CR-131, CR-186) | The task to answer the next reply also asks which promises our earlier emails made that the rules missed, such as "the usual discount". Kept only if the sentence is in that message, is not a question, is not what the rules read, and is not a commitment or earlier suggestion of the company already (same words, or the same figure); at most COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX from one message. Stored as a suggestion (`account_commitment_suggestions`, with the mailbox); drafting and the checker never read it |
| A person or agent keeps or dismisses a suggestion (CR-131) | Keep makes it a commitment (source `extracted`, with its mailbox, thread and message), with the words, kind and figure corrected when given (else the figure is read from the words, else the suggestion's own); Dismiss marks it dismissed. A decided suggestion stays, so it is never suggested again; deciding twice answers 409 `account.suggestion_decided`. In the app, Keep always sends the figure from its own fields (CR-133): a price's amount, currency and unit, a discount's percent, or a term and its length, prefilled from the suggestion and checked before sending (a positive amount, a three-letter currency, a percent up to 100, a whole number of days or months); empty fields, a promise and a next step send `value: null` |
| An Owner or Admin re-reads old memory (CR-131, `POST /v1/companies/account-memory/reread`) | Price locks kept as promises become `price_lock_months` terms (their dedupe key becomes today's); pending introductions that name a teammate are dropped (when BuildBase can be read; else left, `teamRead: false`); old sent mail is read again, ACCOUNT_REREAD_MESSAGES_PER_RUN messages a call (`next` continues), and promises without a figure not recorded for that message become suggestions (origin `reread`), never commitments, so nothing a person removed returns on its own. Counts per kind; a second run changes nothing. Run when a person asks, never on deploy, as the provisioning backfill (T-078) is |

Privacy: a commitment or introduction read from a mailbox carries that mailbox; it shows only to people who may read that mailbox in full, and reaches only drafts in that mailbox or shared ones. Manual entries and notes are everyone's who may see the company. Existing threads without a company were linked once by migration 0040 (the participants' domains, sender first). Deleting a person deletes what was recorded as said to them and their relationships, and the introductions by name they made or that name them. An introduction by name only that no contact matches yet shows on the account under People, with who named them ("Introduced by Priya Raman: “Sofia” (no contact yet)"; `introductions` in `GET /v1/companies/{id}/account` and `get_company`), and whoever may remove a relationship may remove it (`DELETE /v1/companies/{id}/account/introductions/{introducedBy}/{name}`, `manage_account_memory` action `remove_introduction`; CR-130). Suggested commitments follow the same rule: one read from a mailbox shows, and may be kept or dismissed, only by people who may read that mailbox in full (CR-131).

Timeline (CR-131): `GET /v1/companies/{id}/timeline` lists, newest first and by key at the same time, the company's messages in mailboxes the reader may read in full (subject, from, to, and the first ACCOUNT_TIMELINE_SNIPPET_MAX_CHARACTERS of the newest text, read from R2 for the page only), commitments made (at when they were said), suggestions kept or dismissed (at when decided), each note version, relationships and introductions recorded, and attribute values set on the company and its people (archived attributes left out), with the same privacy rule as the account. ACCOUNT_TIMELINE_PAGE_SIZE a page; `next` is an opaque cursor (the last entry's time and key), so a page never repeats or skips an entry; a cursor no page gave answers 400 `account.timeline_cursor_invalid`. Account history (CR-133, migration 0044 `account_history`, written in the same batch as the change): removing a commitment, a note (its last version's text), a relationship or a pending introduction keeps what it said, who removed it and when, with the mailbox and thread it came from, and lists it as `commitment_removed`, `note_removed`, `relationship_removed` or `introduction_removed`; each change of a company's or contact's attribute value keeps the value before and after, listed as `attribute_set` with `previous` (null when it was not set) or `attribute_cleared` with the value it held. Saving the same value again keeps nothing; a member's values belong to no company and are not kept. A removal from a mailbox the reader may not read stays hidden, as the entry was; a removed note shows to everyone who may see the company. What a removal took away is no longer listed itself (the removal entry carries its words). A value set before CR-133 shows once, at when it was last set, with `previous` null. Erasing a person deletes the history rows about them (said to them, naming them, or their contact's attributes).

## Attributes (CR-127)

An attribute is one named fact the workspace keeps about a company, a contact or one of its own members (the sender), with what it means to the AI, so a reply draft knows how to use the value.

| Part | Rule |
| --- | --- |
| Key | Lower snake_case that says what it holds (`preferred_meeting_length_minutes`), at most ATTRIBUTE_KEY_MAX_CHARACTERS; unique in the workspace for its kind of record |
| Title | What people see, at most ATTRIBUTE_TITLE_MAX_CHARACTERS |
| What it means to the AI | Required, at most ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS: when and how a draft should use the value ("Only mention it if they ask about price") |
| Kept about | `company`, `contact` or `member`; fixed once made |
| Type | `text` (at most ATTRIBUTE_VALUE_MAX_CHARACTERS), `number`, `yes_no` (true or false) or `choice` (one of 1 to ATTRIBUTE_CHOICES_MAX choices); fixed once made |
| Archived | Kept with its values, out of the lists unless `?archived=true` and out of drafts; values cannot be set until it is restored |
| Values | One per attribute and record, checked against the type, with who set it and when; `me` names yourself as a member. A company or contact must be in the workspace (`attribute.entity_not_found`); a member value is set only on a member of the workspace as BuildBase lists them, or its creator (`attribute.member_not_found`, 404, CR-128); your own asks BuildBase nothing |

A workspace defines at most ATTRIBUTES_MAX. Owners and Admins define them (`settings.update`); everyone who may see the workspace's records reads them; whoever may change a company's account (`threads.label`) sets values on companies and contacts, and their own as a member; another member's need `settings.update`. A company's account (`GET /v1/companies/{id}/account`) answers the values set on it and its people. Changing an attribute's choices keeps values already set. Deleting a person deletes the values set on their contact.

The first-touch writer reads the same attributes (CR-128, prompt `angles.first_email.v2`, now `v4`): those set on the company, the contact written to and the member who started the research (the first email is written before a mailbox is chosen), at most DRAFT_ATTRIBUTES_MAX in that order, each with its title, key, meaning and value, quoted as untrusted data. An attribute guides the email and is not evidence a claim may cite; a figure an attribute gives is not counted as invented.

## Site signals (CR-141)

Each research run checks the HTML of the pages it stored (no request of its own) for every signal of the catalog in `@ce/core/site-signals`: ad tags (Google Ads, Meta, LinkedIn, TikTok), online booking, live chat, a linked job board, the site builder, HubSpot and Google Tag Manager. Every signal is kept as an observation of that run in `site_signals`, present or absent; a company's current value of a signal is its latest run's, and earlier runs stay as history. A present signal's quote is the tag that matched (or the text around it, within RESEARCH_SNIPPET_MAX_CHARACTERS), word for word from the stored HTML with whitespace folded, with the page, its capture time and hash.

| Use | Present signal | Absent signal |
| --- | --- | --- |
| Filter companies (`signal`, `withoutSignal` on `GET /v1/companies` and `list_companies`) | Yes | Yes, only for companies whose pages were read |
| Evidence a first email may cite | Quotable ones only (not ad tags, site builders or tag managers), at most SITE_SIGNAL_EVIDENCE_MAX, ranked after the agent's quotes (CR-170), `supports` `signal:<code>` | Never: a widget can load late or sit on a page research did not read |
| The first email's material | Marked "site signal" with its label; used only when it supports the pain, in plain words, quoting the code it rests on; the email opens on the reason to write now, one thing seen at the company (CR-189) | Not given |
| Persona rules (fit's `signal` hard rule) | An `excluded` code turns the company away; each `boosted` code adds SITE_SIGNAL_BOOST_POINTS to the score (at most FIT_SCORE_MAX), named in the reason | A `required` code turns the company away |

Persona rules run after size, region and disqualifier, before the answers, and never on a company whose pages were not read. A persona version saved without `siteSignals` keeps the previous version's; versions saved before CR-141 have none. The agent is not shown the rules.

### Signals a workspace defines (CR-180)

The catalog suits some products and says nothing about the buyers of others, so a workspace adds its own as data (`/v1/site-signals`, `own_site_signals`), shared by its personas. The code names no product.

| Part | Rule |
| --- | --- |
| Looks for | **Words**: whole words or phrases of the page's visible text, in any case. **Addresses**: domains the page links to or loads from, subdomains included. Any one found is a match. Typed text is never read as a pattern |
| Limits | OWN_SIGNALS_MAX in use, OWN_SIGNAL_TERMS_MAX words and addresses each |
| Where | The pages research stored, in the same step as the catalog's: no request or credit of its own |
| Used by | Persona rules and the companies filters, by its `sgn_` id beside the catalog's codes. An id not in use in the workspace is refused (`site_signal.unknown`) |
| Not checked | A company researched before the signal, or before the last change to what it looks for (a new version), is neither found nor not found: no rule turns it away and `withoutSignal` leaves it out. `POST /v1/site-signals/{id}/check` looks at the copies younger than PAGE_CACHE_DAYS; without all of them, only a match counts. Fit scores wait for the next research |
| First email | Only when a person turned that on for the signal, and it still is, unchanged, when the email is written. Its evidence `supports` `signal:<id>:<version>` and goes before the catalog's, within SITE_SIGNAL_EVIDENCE_MAX. The material gives its name as a label, not a fact. An absence is never given |
| Trying | `POST /v1/site-signals/try` answers which of the newest OWN_SIGNAL_COMPANIES_PER_CHECK researched companies match, with the words found, and saves nothing |
| Removing | Archived, not brought back; refused while a persona in use has a rule on it (`site_signal.in_use`). What it saw is kept |

Reading needs `resources.read`, the rest `offers.update`, as personas do.

States: drafting, needs_input, needs_approval, approved, sending, sent, discarded. A new prospect message moves any waiting draft back to drafting.

| Case | Waits for approval | Who approves |
| --- | --- | --- |
| Assisted (default) | Every reply | Assignee; admins and reviewers on shared mailboxes |
| Autopilot on allowed intents | Replies to intents not allowed; allowed ones send only if every check passed | Same |
| Private mailbox | Every reply | Owner only |

Approval locks the draft and sets an UNDO_WINDOW_SECONDS alarm on the coordinator; then send in-thread with idempotency key draft id plus version. Remind after APPROVAL_REMINDER_WORKING_HOURS; tell admins after APPROVAL_ESCALATE_HOURS. Store every version, the instruction, who wrote it (the agent or the person), approver and the diff.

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
| Define attributes (CR-127) | Yes | Yes | No | No |
| Set attributes of companies, contacts and yourself | Yes | Yes | Yes | No |
| Sending rules and autopilot | Yes | Yes | No | No |
| Export data | Yes | Yes | No | No |
| Members and billing | Yes | Members only | No | No |

## Delivery problems

What went wrong with an email after it was sent (CR-169), read from the reports that come back to the workspace's mailboxes. Each is kept once per email and person in `delivery_problems`, without the address or the report's text.

| Problem | How it is known | The person | The mailbox |
| --- | --- | --- | --- |
| Bounced | A permanent failure: the address does not exist | Never emailed again; their sequence stops | Pauses above BOUNCE_PAUSE_RATE, from BOUNCE_PAUSE_MIN bounces; a workspace may change both, and a mailbox may have its own (CR-183) |
| Refused | A policy or spam-filter status (x.7.x), or a refusal whose text speaks of spam. Exchange's rules about who may write to one address are not counted | 5.7.x: their sequence stops, and the address is not suppressed. 4.7.x: goes on | Pauses above REFUSAL_PAUSE_RATE, from REFUSAL_PAUSE_MIN refusals |
| Soft bounced | Any other temporary failure, a full mailbox included | Their sequence stops at the SOFT_BOUNCE_STOP_EMAILS'th email to them that soft bounces | Goes on |
| Reported as spam | A complaint report (RFC 5965) of type `abuse`, `fraud`, `opt-out` or `opt-out-list` that names an email the workspace sent | Never emailed again, in any workspace; their sequence stops | Pauses above COMPLAINT_PAUSE_RATE, from COMPLAINT_PAUSE_MIN reports |

A provider's sending limit (5.4.5) is about the mailbox, so it stops no one's sequence. The three rates share the bounce pause's window. The person must be someone the email went to, so a forged report can stop no one else.

Mailboxes, Sending domains shows each domain's counts over DOMAIN_DELIVERY_WINDOW_DAYS. It shows no spam rate: Gmail sends no complaint reports, so a rate made from the reports received would look better than the truth. Gmail's own rate is in [Google Postmaster Tools](https://postmaster.google.com/), and covers personal Gmail addresses only. Yahoo sends reports for each domain enrolled in its [Complaint Feedback Loop](https://senders.yahooinc.com/complaint-feedback-loop); the reporting address must be a mailbox connected to the workspace.

## Unified inbox query

One D1 query over the member's visible mailbox ids (cached VISIBLE_MAILBOX_CACHE_SECONDS), newest activity first, INBOX_PAGE_SIZE per page, keyset paging on (last_activity_at, id). Filter counts come from event-maintained counters. Search: FTS5 over subject, participants and cleaned body; operators from:, to:, mailbox:, company: become filters. Live updates through the WorkspaceLive Durable Object, filtered by visibility.

## Unsubscribe

Headers on every cold email: `List-Unsubscribe: <https://<tracking or platform host>/u/{token}>, <mailto:<mailbox>?subject=unsubscribe%20<message id>>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, covered by the provider's DKIM signature (verified once per provider). POST unsubscribes; GET only shows a confirm page. The message id in the mailto subject says which email it answers, so the person written to is suppressed even when their mail app sends it from another address (CR-166). The suppression list is read again just before an email is handed to the provider, so an opt-out or bounce that lands while it waits for its mailbox stops it. Body line by default: "If this isn't relevant, reply 'stop' and I won't write again."

A footer or signature may carry merge tags (below); `{{unsubscribe_link}}` works in a footer only and is the recipient's own link, the same as in the header. A person may also put one address on the suppression list by hand (`POST /v1/campaigns/do-not-contact/addresses`, CR-164): it holds in every workspace, only its hash is kept, and it cannot be undone.

## Merge tags

Two levels of details the sender writes once (CR-164). `{{company}}` stays the company written to.

| Tag | Kept in | Built in |
| --- | --- | --- |
| `{{our_...}}` | Settings, Company details (`company_details`; the address in `compliance_footer`) | `our_company`, `our_address`, `our_email`, `our_phone`, `our_website` |
| `{{sender_...}}` | The mailbox the email leaves from (`mailbox_sender_details`) | `sender_name` (else the mailbox's display name), `sender_email`, `sender_title`, `sender_phone`, `sender_booking_link` |

Each level takes up to MERGE_TAGS_MAX tags of your own, used with the same prefix. They work in sequence emails, campaign subject lines, footers and signatures, and are read when each email is made, so a change reaches running sequences from the next email. `{{our_phone?}}` is optional: left out when empty, and in a footer or signature its whole line goes when nothing on it has a value. A required tag with no value stops a launch and an approval, and holds a running sequence until it is filled; no email goes out with a gap.

A campaign with no footer of its own ends its emails with the workspace's.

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

## Tasks for agents (CR-185)

A task is one piece of work for an agent: a result to return, by a form, with everything needed to do it. Zorli runs no model, for this or anything else (CR-186). The agent thinks; Zorli decides who gets which task, checks what comes back, and keeps what a prospect would see behind a person. `/v1/tasks`, `/v1/task-types`, `/v1/task-agents`; for agents, the tools `do_tasks` and `manage_tasks` and the skill `do-tasks`.

| Rule | How it works |
| --- | --- |
| Types are data | A type (`task_types`, `task_type_versions`) holds its guide, form fields, tools, approval, priority and hold. A workspace changes them and adds its own; the starter types come with it: `make_something` and `look_something_up`, `read_reply`, `answer_reply` and `nudge_quiet` for replies, `research_company` and `write_first_email`, and `improve_type`, which suggests changes to the others. A change makes a version. Open tasks nobody worked on follow it; a task in progress is finished by the version it was taken with |
| One owner at a time | A task is given out in one database statement, so two agents never get the same one, however many ask at once. Each time it is taken `attempt` goes up; a result with an older attempt, after someone else took it, is refused |
| The hold | An agent holds a task for its type's time (TASK_HOLD_MINUTES, TASK_PAID_HOLD_MINUTES when it spends money, at most TASK_HOLD_MAX_MINUTES). Saving a part or `hold` starts it again. When it ends the task goes back to the list with what was saved; paid work that was not saved goes to a person instead, so nothing is paid for twice |
| Handing over | An agent gives a task back with a reason and a note. `tool_missing` keeps it for an agent that has the tool; `service_down` tries again after TASK_FIRST_RETRY_MINUTES, TASK_SECOND_RETRY_MINUTES and TASK_LAST_RETRY_MINUTES, then goes to a person; `info_missing` goes to a person at once; `cannot_do` counts as a failed attempt. The next agent gets the fields accepted so far and the note, marked as information. An agent is not offered a task it gave up |
| Order | Zorli picks: `top`, `urgent`, `high`, `normal`, `low`, then the due time, then age. Only a person or their agent on their word sets `top`. A Low task moves up after TASK_LOW_RAISE_DAYS |
| Checking | All problems of a result come back at once, by field, with a code, what was sent and what is expected. A field that asks for a source needs the page's address and words copied from it; Zorli reads the page and looks for them. A page it cannot read is kept and marked as not checked. TASK_RESULT_TRIES_MAX results per attempt, TASK_FAILURES_MAX attempts, then a person |
| Approval | `always`, `if_shared` (only when a prospect will see it) or `never`. What a prospect will see always waits for a person, whatever the type says. An agent never approves, finishes a task for a person, or loosens a type's approval |
| No double work | The same type, subject and cause are one unfinished task. A result of the last TASK_RESULT_REUSE_DAYS days is answered instead of doing it again, unless asked with `again` or the type's form changed |
| Facts and thinking (CR-189) | Research returns `findings`, a row for each fact with its page, exact words, date and `seen` or `guessed`; the writer may state only seen ones. A first email names `reason` and `doubt`, or `skip` alone with why nobody should write: the task is then done and no email exists. The product adds these fields to the forms, whatever the workspace made of the types. An agent's email must state something about the company, and a change must be younger than FIRST_EMAIL_FACT_FRESH_DAYS. Stock phrases, the voice settings' banned phrases, long dashes and an opening like the last ones are refused, but not on the last try. `work.example` shows the form of a result. A sentence about the reader's company that is neither listed in `facts` nor said as a guess is refused too; on the last try the email goes to Review marked, and cannot be approved unread with a group. A skipped person shows in **Tasks**, Done, as "Not written" with the reason |
| What the writer learns (CR-189) | Replies by reason over RESULTS_REASON_DAYS, from RESULTS_REASON_PEOPLE_MIN people on, and the last FIRST_EMAIL_LESSONS_SHOWN emails to the persona that people changed or turned down |
| Tasks that wait | A task can wait for up to TASK_WAITS_FOR_MAX others, at most TASK_CHAIN_MAX in a row, named when it is added. It opens when all of them are done, and its agent gets their results. When one is rejected or cancelled it asks a person, goes on without it or is cancelled, as chosen; it can also go on after a set time. What it waits for takes over its urgency and due time, unless a person chose the priority. What waits for a task about private mail is as private itself (`task_links`) |
| Limits | One task per agent, or TASK_SMALL_HELD_PER_AGENT_MAX small ones; TASK_HELD_PER_WORKSPACE_MAX held in a workspace; TASK_AGENT_RATE_LIMIT_REQUESTS calls a minute per agent |
| Pausing | A person pauses the workspace, a person's agents, a type or one agent: nothing new is given out, and what is held may still be handed in. Zorli pauses an agent after TASK_AGENT_FAILURES_MAX failures in a row, and a type when TASK_TYPE_FAILING_AGENTS agents failed at it within TASK_TYPE_FAILING_MINUTES and none succeeded. An agent may pause; only a person resumes |
| Replies | A reply becomes a `read_reply` task, and one that needs an answer then becomes an `answer_reply` task. The product adds these; nobody adds them by hand. The agent gets the conversation, the rules and the facts it may use, with what the prospect wrote marked as untrusted. Its label does what a person's does: it stops, pauses or goes on with emails and is shown in the inbox. A label that lets emails go on again waits for a person, since words in a reply could talk an agent into it. An answer is checked by the draft checker and becomes a draft in the inbox, which a person approves there. Switching one of the two types off gives that step to a person: with `read_reply` off each reply waits as Needs a look, with `answer_reply` off no draft is written, and a rewrite answers `task_type.switched_off` |
| A reply that changes | When the prospect writes again, a person labels or answers first, or the person may no longer be emailed, the unfinished task is cancelled with why, and a result that still comes answers `task.subject_changed`. Emails to the prospect stay held from the moment they reply, whoever reads the reply. While a mailbox's inbox was not read for INBOX_UNREAD_HOLD_MINUTES, its follow-ups are held too and tried again every SEQUENCE_BLOCKED_RETRY_HOURS, since a reply may be waiting there; first emails still go (CR-191) |
| Someone goes quiet (CR-196) | When we answered a reply labelled Interested, Meeting request or Question and nothing came for NUDGE_AFTER_DAYS (a weekend moves it to Monday), a `nudge_quiet` task asks an agent for one short message. It is checked like an answer and waits in the inbox as a draft, which a person approves. A reply of theirs gets one nudge at most. There is none when they or we wrote since, a draft is open, a meeting is booked, the contact is closed or may not be written to; while the mailbox's inbox is not being read it waits. Any mail of ours takes the place of one not sent yet. With the type switched off there are none |
| Late replies | A reply not read within TASK_READ_REPLY_MINUTES (TASK_POSSIBLE_STOP_MINUTES when its words may ask to stop), or not answered within TASK_ANSWER_REPLY_HOURS working hours, tells the mailbox's owner (`tasks_late`), at most once in TASK_LATE_AGAIN_HOURS |
| No agent running (CR-186) | When a task has waited TASK_UNATTENDED_HOURS and no agent asked for work in that time, the workspace's admins are told how many wait (`tasks_late`), at most once in TASK_UNATTENDED_AGAIN_HOURS (`task_alerts`). Work a person paused is not counted. **Home** and **Tasks** say it at once, with the prompt that starts an agent |
| More on its way (CR-186) | An agent that asks when nothing is ready, within TASK_FOLLOW_SECONDS of a finished task or while a company's pages are read (at most TASK_PREPARE_MAX_SECONDS), is told to ask again in TASK_NEXT_WAIT_SECONDS |
| Without an agent (CR-186) | Rules alone read a plain request to stop, in several languages, and an absence notice that names the day of return, at most RETURN_DATE_MAX_DAYS ahead. They stop or pause the emails at once |
| Written again (CR-186) | A person who asks for changes to a draft adds an `answer_reply` task with their words (`tasks.rewrite`). The draft stays as it is, and can be sent, until the agent wrote it again; a person's own edit in the meantime is kept. Asked twice, the last words count |
| Promises (CR-186) | The task to answer a reply also asks which promises our own earlier emails made that the rules missed. Each must be a sentence of that email; it waits on the account for a person to keep or dismiss |
| The short reply first | The workspace may write one text (`agent_work`, `holdingReply`, at most TASK_HOLDING_REPLY_MAX_CHARACTERS). When an answer is late, also one that waits for other tasks, this text becomes a draft marked `holding`, once for each message, and goes out only when a person approves it. The task to answer goes on: the answer is a draft of its own. A holding reply nobody approved yet is discarded when the answer comes or the prospect writes again |
| Research | The product reads and saves a company's pages, then hands them to an agent as one `research_company` task. With that type switched off no page is read, and the run stops as `switched_off`. The run ends there, its brief `waiting`, and goes on when the task does (`research.handed_over`). A site nobody can read makes no task. A cancelled task ends the run, and the company can be researched again |
| The questions | The form starts with the persona's own rules as yes-or-no questions: what rules a company out, then what it must have (its industries, and the persona's **Must have** list, `mustHaves`), then the type's fields, then the buying signals. A field the workspace adds to the type is asked for every company and kept with it. Every rule needs an answer, not found among them, until one rules the company out. A person is named only with a page that shows the name, and only with a title the persona looks for; another is refused with the titles wanted. The agent may also give the company's name, saved when none is known, and its time zone (CR-186) |
| The fit | The product works it out from the checked answers, with no model: the persona's size, region and site rules first, then what rules it out, then what it must have. A company that passes gets the persona's threshold plus FIT_SIGNAL_POINTS for each signal. An answer whose quote is not on its page counts as not known. When something it must have is not known and nothing turned it away, a person decides on the task: approving lets it through, rejecting turns it down with their reason. |
| First emails | The first emails are tasks too: one `write_first_email` for each person of a company that fits (at most five), and for someone added later. The material has the rules, the offer and the numbered evidence, and the result is checked: every fact is quoted, no figure is made up, and the length is kept. It then waits in **Review**, which shows the email as its campaign words it around the agent's texts, tags filled in (CR-186), where a person approves it. A reopened task writes over its email until someone decides on it; an email written again since you read it cannot be approved unread (`review.email_changed`). Researching a company again cancels the emails its earlier run asked for |
| Follow-ups written for each person (CR-197) | A later email of a sequence may use `{{ai:follow_up_1}}` to `{{ai:follow_up_4}}`. When the campaign that would send a first email uses them, its task asks for those texts too, with the same checks, at most FOLLOW_UP_MAX_WORDS words each and no sentence said twice. **Review** shows the later emails under the first (`followUps`), and one approval covers them all. An email written before the tag was added has no such text: its approval is refused (`review.sequence_slots_missing`) until a person writes it with **Edit draft** or the email is written again. People already enrolled keep their sequence version |
| No limit on emails ready (CR-187) | Research and first emails go on however many emails wait in Review or are approved and not sent yet. Approved emails queue, and each mailbox sends them within its daily cap, spacing and send window. To hold the work back, a person pauses the task type |
| Replies and the daily cap (CR-200) | An approved reply counts toward its mailbox's daily cap but never waits for it: it takes the next slot, SEND_SPACING_MIN_SECONDS or more after the last email, ahead of cold emails that wait. Cold emails make the room, so a day with replies may hold a few more emails than the cap |
| Who goes first (CR-201) | When a mailbox has no room left today, its sequence emails wait in turn: follow-ups before first emails, and in each group whoever has waited longest (a first email since its approval, a follow-up since it was due). A follow-up also takes the slot of a first email that has not left yet, which moves on. An email gets a slot only inside its recipient's send window, and room is kept for one before it whose window opens later. One that does not come back when it should (stopped, paused) loses its place and holds nobody up |
| Waiting to send (CR-202) | **Mailboxes** lists the sequence emails that are due and have not left, soonest first, with what each waits for: its turn (the gap between emails), the daily limit, the send window, or a pause. The same line stands beside a running contact in a campaign and a sequence. The time is a forecast made by playing the mailbox's next days through in the turns it sends in, follow-ups that fall due meanwhile included; it stores nothing, and replies, stops and later approvals change it. At most SEND_QUEUE_MAX running enrolments are read, and the list says so when there are more. People of a campaign that is a draft or paused are not listed |
| How long a batch takes (CR-203) | Before first emails are approved, one by one or in a group, **Review** says about when the last should go and on how many sending days: the people are shared out over the campaign's mailboxes as an approval does, behind the emails that wait already. A group is reckoned in the reader's time zone, since not everyone's is known. Nothing is said for one email while its campaign is not running. The estimate never stands in the way of approving |
| Where everyone is (CR-204) | Each person and each company has exactly one stage, with a reason, worked out when it is read and stored nowhere (`packages/db/src/repository/places.ts`), so the counts add up to everybody. For a person a running or paused enrolment decides first, then an email in Review, a first email being written, an enrolment that ended, and last the company's research and fit. **People** lists everyone, people enrolled by address alone included; **Companies**, a company's page and **Home** use the same stages. An email for a colleague's private persona is counted in Review, and the reason says that it waits for that colleague. A campaign's contacts and its stuck sends are counted over all of them |
| The schedule (CR-206) | **Schedule** (`GET /v1/send-queue/schedule`) has everyone in a running sequence with each email that left, the next one and those after it. The next one's time is the forecast of the send queue (CR-202) when it is due, or the time it is to be prepared when it is not. Every later one stands its step's wait after the email before it, so it is the earliest time, not a promise: daily limits, send windows and holidays can move it. One that cannot go now, such as in a pause, is held, and nothing after it is drawn |
| Results day by day (CR-206) | `byDay` in Results has one row for each day of the period, up to today, in UTC. Emails count on the day they left; replies and positive replies on the day of the person's first email, as everywhere in Results |
| Approving in groups | First emails of one campaign that passed every check, are as written, and whose company still fits can be approved together in **Review** (`/v1/email-groups`), up to EMAIL_GROUP_MAX at a time and only when all were written with the same version of the instructions. The product picks EMAIL_GROUP_SAMPLE of them at random to read; a person approves each, and only then the rest. Rejecting one stops it. After a change to one, the person says whether the others need it too. Every email of the rest goes through its own approval, with every check, EMAIL_GROUP_BATCH_SIZE at a time; one that is refused leaves the group with the reason and waits for its own approval |
| After a group | A stopped group's waiting emails can go back to the agents with the reason, one task each; until written again they are out of Review and cannot be approved (`review.being_rewritten`). Approvals of a group can be taken back for every email that is not sent. An agent sees groups, but starting, approving, stopping and taking back are a person's |
| Rules | A rule (`task_rules`, `/v1/task-rules`) adds tasks when something happens: a reply is labelled, a company fits, a follow-up is due, a meeting is booked, or nobody answered for `waitDays` after the last email. It can be limited to labels, replies that ask to see something, personas and campaigns, and has 1 to TASK_RULE_STEPS_MAX steps, each a task for any agent or for one person, that may wait for the steps before it. Six ready-made rules come with a workspace, all off |
| What a rule never does | It runs once for the same thing (`task_rule_runs`, one row for a rule and a cause, written before any task). It adds nothing while its earlier tasks for the same company are unfinished, nor beyond `perDay` runs in 24 hours, nor when a type it uses is off; the row keeps which. The end of a task starts no rule, so rules cannot loop. With `askFirst`, and for a task an agent proposes (`suggest`), nothing starts until a person says yes |
| Rules and the answer | With `answerWaitsHours`, the task to answer the reply waits for the rule's tasks and is written from their results, or without them after that time. When the prospect writes again, the rule's tasks go on and the new answer waits for them |
| Types get better | After every TASK_IMPROVE_AFTER finished tasks of a type, when at least TASK_IMPROVE_SIGNALS_MIN of them were changed, turned down or sent back by a check, an agent gets one `improve_type` task with those cases, how each version did, and the earlier suggestions with what the person said. It may suggest one new guide, and more help, a lower word count or words to use or avoid for a field, or one new field, naming at least TASK_IMPROVE_CASES_MIN of the cases as the reason. It never touches approval, tools, holds or priority. A person sees now and suggested side by side; approving makes the next version. A suggestion for a version no longer in use is refused (`task_type.changed`). Work on private mail is looked at apart, by those who may read it |
| A note that always holds | Asking for changes or rejecting with `always` adds the note to the type's guide as a new version, in the same step, for whoever may change types. `/v1/task-types/{typeId}/versions` answers each version with what became of its tasks in TASK_RESULTS_DAYS days, and any of them can be put back as the next version. `/v1/task-types/{typeId}/improve` asks for a suggestion now |
| Privacy | A task about a conversation is seen, and given, only to people who may read its mailbox. Deleting a person deletes the tasks and history that name them; an export leaves out the text of tasks of others' private mailboxes |

Every answer to an agent at work has one form: `ok`, `code`, `message`, `next_step`, and with it the fields to fix, the seconds to wait, the task, the agent's number and a `reference` for the logs. What happened answers 200, success or not, as `next_step` says what to do: `continue`, `fix_and_resend`, `wait_and_retry`, `read_again`, `take_next`, `ask_person` or `stop`. The codes are in `packages/core/src/tasks/codes.ts`, where the skill gets them too, and never change their meaning.

Every change to a task writes one line in `task_history` in the same batch: what happened, who did it, and why. `task.created`, `task.finished`, `task.failed`, `task.cancelled`, `task.blocked` and `task.late` are also events, with ids and codes only.

## Approvals and autonomy for AI agents (MCP)

Agents act as the granting user with the same visibility and permissions. Send tools respect the workspace autonomy level; nothing an agent does bypasses approval.
