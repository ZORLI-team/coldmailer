# Constants

Every policy number lives here and in `packages/core/src/constants/index.ts`, which a unit test keeps identical to this table. Code never writes these values as literals. Scope: `fixed` (code only), `instance` (instance admin may change), `workspace` (workspace admin may change within instance limits).

## Sending

| Name                               | Value                                 | Unit       | Scope     | Meaning                                                                                                                                                           |
| ---------------------------------- | ------------------------------------- | ---------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DAILY_CAP_WARMED`                 | `30`                                  | emails/day | workspace | Default daily sends for a warmed mailbox.                                                                                                                         |
| `RAMP_START_PER_DAY`               | `5`                                   | emails/day | workspace | Daily cap on a new mailbox's first day.                                                                                                                           |
| `RAMP_STEP_PER_DAY`                | `2`                                   | emails/day | workspace | Daily cap increase per day until the warmed cap.                                                                                                                  |
| `SEND_SPACING_MIN_SECONDS`         | `240`                                 | seconds    | workspace | Minimum random gap between sends from one mailbox.                                                                                                                |
| `SEND_SPACING_MAX_SECONDS`         | `540`                                 | seconds    | workspace | Maximum random gap between sends from one mailbox.                                                                                                                |
| `SEND_WINDOW_START`                | `"08:00"`                             | local time | workspace | Start of the send window in the prospect's time zone.                                                                                                             |
| `SEND_WINDOW_END`                  | `"17:30"`                             | local time | workspace | End of the send window in the prospect's time zone.                                                                                                               |
| `SEND_WINDOW_DAYS`                 | `["mon", "tue", "wed", "thu", "fri"]` | days       | workspace | Days the send window is open.                                                                                                                                     |
| `MAX_MAILBOXES_PER_DOMAIN`         | `3`                                   | mailboxes  | instance  | Most mailboxes allowed on one sending domain.                                                                                                                     |
| `DOMAIN_WARN_DAILY_VOLUME`         | `2000`                                | emails/day | instance  | Warn when a primary domain sends this many in a day.                                                                                                              |
| `SENDING_DOMAINS_MAX`              | `100`                                 | domains    | fixed     | Most sending domains one workspace may add.                                                                                                                       |
| `DOMAIN_RECHECK_HOURS`             | `24`                                  | hours      | fixed     | How often each sending domain's MX, SPF, DKIM and DMARC records are checked again.                                                                                |
| `DOMAIN_CHECKS_PER_SWEEP`          | `3`                                   | domains    | fixed     | Most sending domains one run of the recheck job checks, so its DNS lookups stay within a Worker's 50 subrequests; the rest wait for the next minute's run.        |
| `DNS_LOOKUP_TIMEOUT_SECONDS`       | `5`                                   | seconds    | fixed     | Longest wait for one DNS-over-HTTPS lookup or Cloudflare DNS call before it counts as failed.                                                                     |
| `UNSUBSCRIBE_TOKEN_MAX_CHARACTERS` | `256`                                 | characters | fixed     | Longest `/u/{token}` unsubscribe token read; a longer one is refused as not ours before any work.                                                                 |
| `BOUNCE_PAUSE_RATE`                | `0.03`                                | ratio      | workspace | Bounce rate that pauses a mailbox.                                                                                                                                |
| `BOUNCE_PAUSE_WINDOW_DAYS`         | `7`                                   | days       | fixed     | Window for the bounce rate.                                                                                                                                       |
| `UNDO_WINDOW_SECONDS`              | `30`                                  | seconds    | workspace | Delay after approval before a reply leaves.                                                                                                                       |
| `FIRST_EMAIL_MAX_WORDS`            | `120`                                 | words      | workspace | Lint limit for a sequence's first email.                                                                                                                          |
| `FIRST_EMAIL_MAX_LINKS`            | `0`                                   | links      | workspace | Links allowed in a first email.                                                                                                                                   |
| `SEND_RECIPIENTS_MAX`              | `20`                                  | addresses  | fixed     | Most To and Cc addresses one sent message may carry.                                                                                                              |
| `TEMPLATE_MAX_CHARACTERS`          | `20000`                               | characters | fixed     | Longest template subject or body, or slot value, the send interface accepts.                                                                                      |
| `SIGNATURE_MAX_CHARACTERS`         | `2000`                                | characters | fixed     | Longest signature of a mailbox or member.                                                                                                                         |
| `COOLDOWN_AFTER_SEQUENCE_DAYS`     | `90`                                  | days       | workspace | Wait before a finished contact can join another campaign.                                                                                                         |
| `SEQUENCE_STEPS_MAX`               | `10`                                  | steps      | fixed     | Most steps one sequence version may have.                                                                                                                         |
| `SEQUENCE_STEP_DELAY_MAX_DAYS`     | `90`                                  | days       | fixed     | Longest wait a sequence step may set after the step before it.                                                                                                    |
| `OUT_OF_OFFICE_PAUSE_DAYS`         | `7`                                   | days       | fixed     | How long an absence notice without a return date pauses the contact's enrolment.                                                                                  |
| `SEQUENCE_WAIT_MAX_DAYS`           | `30`                                  | days       | fixed     | Longest single wait of a sequence Workflow before it checks its enrolment again.                                                                                  |
| `SEQUENCE_CHECKS_MAX`              | `500`                                 | checks     | fixed     | Most checks one enrolment's Workflow makes before it stops as expired (Workflows limit an instance's steps).                                                      |
| `SEQUENCES_PAGE_SIZE`              | `50`                                  | rows       | fixed     | Most sequences or enrolments per page, and per batch when many enrolments stop at once.                                                                           |
| `SEND_STUCK_MINUTES`               | `15`                                  | minutes    | fixed     | How long a message may stay `sending` (a crash between claiming and the provider's answer) before it shows as Needs a look; it is never sent again automatically. |

## Prospecting

| Name                                     | Value     | Unit       | Scope     | Meaning                                                                                                                                                 |
| ---------------------------------------- | --------- | ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REVERIFY_EMAIL_AFTER_DAYS`              | `90`      | days       | workspace | Re-check an address older than this before sending.                                                                                                     |
| `RESEARCH_MAX_PAGES`                     | `8`       | pages      | workspace | Page budget per company.                                                                                                                                |
| `PAGE_CACHE_DAYS`                        | `30`      | days       | instance  | Fetched page cache lifetime in R2.                                                                                                                      |
| `FIT_THRESHOLD_DEFAULT`                  | `60`      | score      | workspace | Default fit threshold out of 100.                                                                                                                       |
| `MAX_CONTACTS_PER_COMPANY`               | `3`       | contacts   | workspace | Most contacts enrolled per company.                                                                                                                     |
| `CALIBRATION_SAMPLE_SIZE`                | `10`      | companies  | fixed     | Companies researched in a calibration run.                                                                                                              |
| `OFFERS_PAGE_SIZE`                       | `50`      | rows       | fixed     | Most offers per page of the offers API.                                                                                                                 |
| `OFFER_TEXT_MAX_CHARACTERS`              | `1000`    | characters | fixed     | Longest one-liner, value prop, proof point, pricing policy, approved answer or answer question of an offer.                                             |
| `OFFER_LIST_ITEMS_MAX`                   | `10`      | items      | fixed     | Most value props, and most proof points, one offer version may list.                                                                                    |
| `OFFER_ANSWERS_MAX`                      | `200`     | answers    | fixed     | Most approved answers one offer may keep; all of them reach the drafting context.                                                                       |
| `OFFER_PAGE_TIMEOUT_SECONDS`             | `10`      | seconds    | fixed     | Longest wait for a product page the offer agent reads before the draft fails as unreachable.                                                            |
| `OFFER_PAGE_MAX_BYTES`                   | `1000000` | bytes      | fixed     | Most bytes of a product page the offer agent reads; the rest is ignored.                                                                                |
| `OFFER_PAGE_REDIRECTS_MAX`               | `3`       | redirects  | fixed     | Most redirects followed from a product address, each checked like the first.                                                                            |
| `OFFER_PAGE_TEXT_MAX_CHARACTERS`         | `12000`   | characters | fixed     | Longest product page text, after markup is removed, that the offer agent passes to the model.                                                           |
| `PERSONA_TEXT_MAX_CHARACTERS`            | `200`     | characters | fixed     | Longest title, signal, keyword, negative keyword, pain, disqualifier, industry, location or page to read in a persona.                                  |
| `PERSONA_WHY_MAX_CHARACTERS`             | `500`     | characters | fixed     | Longest why note of one part of a persona.                                                                                                              |
| `PERSONA_LIST_ITEMS_MAX`                 | `20`      | items      | fixed     | Most values one list of a persona version may hold (titles, signals, keywords and the rest).                                                            |
| `FIT_SCORE_MAX`                          | `100`     | score      | fixed     | Top of the fit score scale; a persona's fit threshold lies between 0 and this.                                                                          |
| `PERSONA_AGENT_MESSAGE_MAX_CHARACTERS`   | `2000`    | characters | fixed     | Longest message a person sends the persona agent, and longest reply it keeps.                                                                           |
| `PERSONA_AGENT_MESSAGES_MAX`             | `200`     | messages   | fixed     | Most messages one persona agent conversation keeps; the oldest are dropped first.                                                                       |
| `PERSONA_AGENT_HISTORY_MESSAGES`         | `20`      | messages   | fixed     | Most recent messages of a conversation the persona agent passes to the model with each new message.                                                     |
| `PERSONA_AGENT_PAGES_PER_MESSAGE`        | `4`       | pages      | fixed     | Most pages the persona agent reads through Browser Run for one message.                                                                                 |
| `PERSONA_AGENT_PAGE_TIMEOUT_SECONDS`     | `30`      | seconds    | fixed     | Longest wait for one page the persona agent reads before it counts as unreadable.                                                                       |
| `PERSONA_AGENT_PAGE_MAX_CHARACTERS`      | `1000000` | characters | fixed     | Most characters of a rendered page the persona agent reads; the rest is ignored.                                                                        |
| `PERSONA_AGENT_PAGE_TEXT_MAX_CHARACTERS` | `6000`    | characters | fixed     | Longest text of one page, after markup is removed, that the persona agent passes to the model.                                                          |
| `TEMPLATE_LIBRARY_CACHE_SECONDS`         | `300`     | seconds    | fixed     | How long templates read from BuildBase Collections stay fresh in the shared cache when BuildBase names no max-age; then the copy is checked again.      |
| `TEMPLATE_LIBRARY_ITEMS_MAX`             | `100`     | templates  | fixed     | Most templates of one kind the template library offers; the rest of the collection is left out.                                                         |
| `IMPORT_ROWS_MAX`                        | `1000`    | rows       | fixed     | Most data rows one CSV import, or most domains one domain list, may hold; a longer file is refused before anything is saved.                            |
| `IMPORT_CSV_MAX_CHARACTERS`              | `2000000` | characters | fixed     | Longest CSV text one import accepts.                                                                                                                    |
| `IMPORT_FIELD_MAX_CHARACTERS`            | `200`     | characters | fixed     | Longest value an import keeps for one field (a name, title, industry, location, address or domain); a row with a longer one is skipped with its reason. |
| `IMPORT_COLUMNS_MAX`                     | `50`      | columns    | fixed     | Most columns a CSV import reads; a file with more is refused.                                                                                           |
| `COMPANIES_PAGE_SIZE`                    | `50`      | rows       | fixed     | Most companies per page of the companies API, and most imports listed.                                                                                  |
| `DISCOVERY_RESULTS_MAX`                  | `25`      | companies  | fixed     | Most companies one discovery search asks an outside provider for.                                                                                       |
| `DISCOVERY_TIMEOUT_SECONDS`              | `15`      | seconds    | fixed     | Longest wait for an outside discovery provider's answer before the search fails as unavailable.                                                         |
| `D1_BOUND_PARAMETERS_MAX`                | `100`     | parameters | fixed     | Most values D1 binds to one statement; inserts of many rows are split to stay within it.                                                                |
| `RESEARCH_PAGE_TIMEOUT_SECONDS`          | `10`      | seconds    | fixed     | Longest wait for one company page (or its robots.txt) research reads before it counts as unreachable.                                                   |
| `RESEARCH_PAGE_MAX_BYTES`                | `1000000` | bytes      | fixed     | Most bytes of one company page or robots.txt research reads; the rest is ignored.                                                                       |
| `RESEARCH_PAGE_REDIRECTS_MAX`            | `3`       | redirects  | fixed     | Most redirects research follows from one page address, each kept on the company's own site.                                                             |
| `RESEARCH_PAGE_TEXT_MAX_CHARACTERS`      | `6000`    | characters | fixed     | Longest text of one page, after markup is removed, that research passes to the model.                                                                   |
| `RESEARCH_PAGE_TEXT_MIN_CHARACTERS`      | `200`     | characters | fixed     | A page read with fetch whose text is shorter than this is read again through Browser Run, when the Worker has it.                                       |
| `RESEARCH_THIN_TEXT_MIN_CHARACTERS`      | `500`     | characters | fixed     | Research whose pages hold less text than this in all is thin and flagged for review.                                                                    |
| `RESEARCH_EVIDENCE_MAX`                  | `12`      | snippets   | fixed     | Most evidence snippets one research run keeps.                                                                                                          |
| `RESEARCH_SNIPPET_MAX_CHARACTERS`        | `300`     | characters | fixed     | Longest evidence snippet research keeps.                                                                                                                |
| `RESEARCH_BRIEF_MAX_CHARACTERS`          | `1000`    | characters | fixed     | Longest company brief research writes.                                                                                                                  |
| `RESEARCH_FACT_ITEMS_MAX`                | `10`      | items      | fixed     | Most items in one list field of a research extraction (locations, hiring, tools, signals).                                                              |
| `FIT_REASON_MAX_CHARACTERS`              | `300`     | characters | fixed     | Longest reason a fit score keeps: the model's one line, or the hard rule's.                                                                             |
| `FIT_PAGE_SIZE`                          | `50`      | rows       | fixed     | Most companies per page of the rejected list.                                                                                                           |
| `FIT_EVAL_ACCURACY_MIN`                  | `0.9`     | ratio      | fixed     | Share of the fit evaluation set whose accept or reject must be right for `pnpm verify` to pass (CL-AI-05).                                              |
| `FIT_EVAL_MIN_COMPANIES`                 | `40`      | companies  | fixed     | Fewest labelled companies a fit evaluation set may have.                                                                                                |
| `FIT_EVAL_MIN_PER_KIND`                  | `5`       | companies  | fixed     | Fewest companies of each kind in a fit evaluation set: fitting and not fitting (and, in the synthetic set, turned away by each hard rule).              |
| `CONTACT_PAGE_PEOPLE_MAX`                | `50`      | people     | fixed     | Most people contact finding reads from one saved page of a company.                                                                                     |
| `CONTACT_PATTERN_MIN_EXAMPLES`           | `2`       | addresses  | fixed     | Fewest known addresses at a domain that must follow one pattern before an address made from that pattern counts as valid; with fewer it is risky.       |
| `CONTACT_PROVIDER_TIMEOUT_SECONDS`       | `15`      | seconds    | fixed     | Longest wait for an outside finder's or verifier's answer before it counts as unavailable.                                                              |
| `CONTACT_EMAILS_PAGE_SIZE`               | `50`      | rows       | fixed     | Most checked addresses answered for one company by the contacts API.                                                                                    |
| `ANGLE_MAX_REGENERATIONS`                | `1`       | attempts   | fixed     | Regenerations of an angle after a failed evidence or first-email check, before it is flagged for a person.                                              |
| `ANGLE_TEXT_MAX_CHARACTERS`              | `300`     | characters | fixed     | Longest use case, pain hypothesis or claim an angle keeps.                                                                                              |
| `ANGLE_SLOT_MAX_CHARACTERS`              | `600`     | characters | fixed     | Longest text the angle writer may put in one AI slot of a first email.                                                                                  |
| `ANGLE_SLOTS_MAX`                        | `10`      | slots      | fixed     | Most AI slot texts one angle answer may hold.                                                                                                           |
| `ANGLE_CLAIMS_MAX`                       | `8`       | claims     | fixed     | Most numbered claims one angle may make.                                                                                                                |
| `ANGLE_CHECK_EVAL_ACCURACY_MIN`          | `0.95`    | ratio      | fixed     | Share of the angle checker's evaluation set it must judge exactly right for `pnpm verify` to pass (CL-AI-05).                                           |
| `ANGLE_CHECK_EVAL_MIN_CASES`             | `40`      | cases      | fixed     | Fewest cases an angle checker evaluation set may have.                                                                                                  |
| `REVIEW_PAGE_SIZE`                       | `50`      | companies  | fixed     | Most companies per page of the review queue, best fit first; each brings its contacts' angles.                                                          |
| `REVIEW_FEEDBACK_MAX`                    | `200`     | rows       | fixed     | Most calibration marks, and most review rejections, read for one persona when its proposed changes are worked out (newest first).                       |
| `PERSONA_PROPOSAL_MIN_SIGNALS`           | `2`       | marks      | fixed     | Fewest not-fit marks or wrong-person rejections that must agree before a keyword or title change is proposed for a persona.                             |
| `CAMPAIGNS_PAGE_SIZE`                    | `50`      | rows       | fixed     | Most campaigns, enrolments or do-not-contact domains per page of the campaigns API.                                                                     |
| `CAMPAIGN_MAILBOXES_MAX`                 | `20`      | mailboxes  | fixed     | Most mailboxes in one campaign's pool.                                                                                                                  |
| `CAMPAIGN_SUBJECTS_MAX`                  | `2`       | subjects   | fixed     | Most first-email subject lines one campaign tests against each other (A/B).                                                                             |
| `CAMPAIGN_TEXT_MAX_CHARACTERS`           | `500`     | characters | fixed     | Longest campaign name, A/B subject line, postal address or opt-out line.                                                                                |
| `RESULTS_PERIOD_DAYS_DEFAULT`            | `30`      | days       | fixed     | Days the results cover until a person picks another period (UTC days, today included).                                                                  |
| `RESULTS_PERIOD_DAYS_MAX`                | `90`      | days       | fixed     | Longest period the results API answers for.                                                                                                             |
| `RESULTS_COUNT_ROWS_MAX`                 | `10000`   | rows       | fixed     | Most counter rows (one group on one day) one results answer reads; beyond it the answer says it is partial.                                             |
| `RESULTS_THREADS_PAGE_SIZE`              | `50`      | threads    | fixed     | Most threads per page of a result's drill-down.                                                                                                         |

## Sync

| Name                                | Value        | Unit     | Scope    | Meaning                                                                                                                     |
| ----------------------------------- | ------------ | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| `CATCHUP_SYNC_MINUTES`              | `15`         | minutes  | fixed    | Catch-up sync interval for every mailbox.                                                                                   |
| `GMAIL_POLL_SECONDS`                | `90`         | seconds  | instance | Gmail history polling interval when push is off.                                                                            |
| `IMAP_POLL_SECONDS`                 | `90`         | seconds  | instance | IMAP polling interval.                                                                                                      |
| `GMAIL_WATCH_RENEW_HOURS`           | `24`         | hours    | fixed    | Renew Gmail watches this often when push is on.                                                                             |
| `GRAPH_SUBSCRIPTION_RENEW_HOURS`    | `48`         | hours    | fixed    | Renew Graph mail subscriptions this often (maximum life is under 7 days).                                                   |
| `GRAPH_SUBSCRIPTION_LIFETIME_HOURS` | `70`         | hours    | fixed    | Life a Graph mail subscription is asked for when made or renewed (Outlook allows at most 4230 minutes).                     |
| `TOKEN_REFRESH_SKEW_SECONDS`        | `300`        | seconds  | fixed    | Refresh access tokens this long before expiry.                                                                              |
| `PROVIDER_APP_FAILURE_WINDOW_HOURS` | `24`         | hours    | fixed    | Window of the token refresh failures a provider app's health counts.                                                        |
| `PROVIDER_APP_FAILURES_COUNTED_MAX` | `1000`       | failures | fixed    | Most refresh failures a provider app's health counts in its window; more show as this number.                               |
| `PROVIDER_APP_SECRET_WARN_DAYS`     | `30`         | days     | fixed    | Days before a Microsoft client secret expires that its provider app shows a warning.                                        |
| `TOKEN_REFRESH_DEGRADED_AFTER`      | `3`          | failures | fixed    | Token refreshes in a row that may fail with a 429, 5xx or timeout before the mailbox shows Degraded.                        |
| `SMTP_PORTS`                        | `[465, 587]` | ports    | fixed    | The only SMTP ports a mailbox may use: 465 (TLS) and 587 (STARTTLS).                                                        |
| `IMAP_PORTS`                        | `[993]`      | ports    | fixed    | The only IMAP port a mailbox may use: 993 (TLS).                                                                            |
| `MAIL_SERVER_TIMEOUT_SECONDS`       | `30`         | seconds  | fixed    | Longest wait for an SMTP or IMAP server to connect or answer before the call counts as unavailable and is retried.          |
| `SMTP_REPLY_MAX_BYTES`              | `65536`      | bytes    | fixed    | Largest SMTP reply the adapter reads, all its lines together (64 KiB); RFC 5321 reply lines are at most 512 bytes and a long EHLO reply is a few KB. A bigger one closes the connection as `mail.answer_too_large` (F-020, T-086). |
| `IMAP_LINE_MAX_BYTES`               | `8388608`    | bytes    | fixed    | Longest IMAP answer line the adapter reads, literals not counted (8 MiB): a UID SEARCH answers every UID above the cursor on one line, about a million UIDs. A longer one closes the connection as `mail.answer_too_large` (F-020, T-086). |
| `IMAP_LITERAL_MAX_BYTES`            | `52428800`   | bytes    | fixed    | Largest IMAP literal the adapter reads, that is one raw message (50 MiB): above Gmail's 50 MB and Microsoft 365's 36 MB default incoming limits, and far above what the product sends (DRAFT_BODY_MAX_CHARACTERS, no attachments). A bigger one is refused before it is read, as `mail.answer_too_large` (F-020, T-086). |
| `IMAP_ANSWER_MAX_BYTES`             | `67108864`   | bytes    | fixed    | Most bytes of one IMAP command's whole answer, its lines and literals together (64 MiB, half a Worker's 128 MB memory), so endless lines or literals cannot fill the Worker. More closes the connection as `mail.answer_too_large` (F-020, T-086). |
| `SYNC_READ_BATCH_MESSAGES`          | `25`         | messages | fixed    | Most messages asked of a mailbox's adapter in one read of the inbound sync.                                                 |
| `SYNC_READS_PER_RUN`                | `4`          | reads    | fixed    | Most reads in one sync run of a mailbox; what is left waits for the next run, so a run stays within a Worker's subrequests. |
| `RESYNC_THREADS_MAX`                | `50`         | threads  | fixed    | Most recent outreach threads of a mailbox re-read after its cursor expired.                                                 |

## Auth

| Name                                  | Value | Unit    | Scope    | Meaning                                           |
| ------------------------------------- | ----- | ------- | -------- | ------------------------------------------------- |
| `OAUTH_STATE_TTL_SECONDS`             | `600` | seconds | fixed    | Lifetime of an OAuth state value.                 |
| `SESSION_CACHE_SECONDS`               | `60`  | seconds | fixed    | How long a validated BuildBase session is cached. |
| `RECENT_SIGNIN_FOR_SENSITIVE_MINUTES` | `15`  | minutes | instance | Sign-in age required for sensitive actions.       |

## Platform

| Name                                 | Value  | Unit       | Scope | Meaning                                                                                                        |
| ------------------------------------ | ------ | ---------- | ----- | -------------------------------------------------------------------------------------------------------------- |
| `SETTINGS_CACHE_SECONDS`             | `60`   | seconds    | fixed | Settings cache lifetime in KV.                                                                                 |
| `RESOURCES_PAGE_SIZE`                | `100`  | resources  | fixed | Most resources per page of the visible resources API.                                                          |
| `SETUP_CODE_CHARACTERS`              | `20`   | characters | fixed | Length of the one-time first-run setup code (base32, 100 random bits) the API writes to its logs (D-024).      |
| `SETUP_CLAIM_COOKIE_SECONDS`         | `3600` | seconds    | fixed | How long the browser that entered the setup code may claim the first instance admin at sign-in (D-024).        |
| `APP_ORIGINS_MAX`                    | `20`   | origins    | fixed | Most app origins an instance admin may save in setup (D-024).                                                  |
| `PROVIDER_APPS_MAX`                  | `50`   | apps       | fixed | Most provider apps one workspace, or the instance, may hold.                                                   |
| `MAILBOXES_MAX`                      | `200`  | mailboxes  | fixed | Most mailboxes one workspace may have connected at once.                                                       |
| `BILLING_PLAN_CACHE_SECONDS`         | `60`   | seconds    | fixed | Hosted mode: how long an isolate keeps a workspace's plan (features and limits) read from BuildBase.           |
| `BILLING_HOLD_SECONDS`               | `900`  | seconds    | fixed | Hosted mode: how long an unsettled credit hold lives before BuildBase gives it back.                           |
| `BILLING_RESEARCH_STEP_CREDITS`      | `10`   | credits    | fixed | Hosted mode: credits held before each research step that reads pages or asks a model, settled at what it used. |
| `BILLING_DRAFT_CREDITS`              | `5`    | credits    | fixed | Hosted mode: credits held before drafting or rewriting a reply, settled at what it used.                       |
| `BILLING_PERSONA_TURN_CREDITS`       | `5`    | credits    | fixed | Hosted mode: credits held before each persona agent turn, settled at what it used.                             |
| `BILLING_TOKENS_PER_CREDIT`          | `1000` | tokens     | fixed | Hosted mode: Workers AI tokens (input and output) one credit pays for, rounded up per unit of work.            |
| `BILLING_BROWSER_SECONDS_PER_CREDIT` | `10`   | seconds    | fixed | Hosted mode: Browser Run seconds one credit pays for, rounded up per unit of work.                             |
| `EXPORT_READ_ROWS`                   | `500`  | rows       | fixed | Most rows a workspace export reads from one table per query (F-052).                                           |
| `EXPORT_RETENTION_DAYS`              | `7`    | days       | fixed | How long a workspace export's zip stays in R2 before the hourly cleanup deletes it (F-052, T-069).             |
| `EXPORT_MAX_BYTES`                   | `1073741824` | bytes | fixed | Largest workspace export zip (1 GiB); a bigger one stops, aborts its upload and fails as `data_rights.export_over_limit` (F-052, T-083). |
| `EXPORT_PART_BYTES`                  | `8388608` | bytes | fixed | Size of each R2 multipart part a workspace export is uploaded in (8 MiB; R2 asks at least 5 MiB), and so about the most of the zip the Worker holds at once (F-052, T-083). |
| `R2_DELETE_KEYS_MAX`                 | `1000` | objects    | fixed | Most R2 objects one delete call removes, and one listing answers (R2's own limit).                             |

## Inbox

| Name                              | Value | Unit          | Scope     | Meaning                                                                                                                 |
| --------------------------------- | ----- | ------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| `VISIBLE_MAILBOX_CACHE_SECONDS`   | `60`  | seconds       | fixed     | Cache lifetime of a member's visible mailbox list.                                                                      |
| `INBOX_PAGE_SIZE`                 | `50`  | threads       | fixed     | Threads per inbox page.                                                                                                 |
| `APPROVAL_REMINDER_WORKING_HOURS` | `4`   | working hours | workspace | Remind the approver after this long.                                                                                    |
| `APPROVAL_ESCALATE_HOURS`         | `24`  | hours         | workspace | Tell admins after this long.                                                                                            |
| `APPROVAL_REMINDERS_PER_SWEEP`    | `50`  | drafts        | fixed     | Most waiting drafts one run of the approval reminder job reminds or escalates; the rest wait for the next minute's run. |
| `DRAFT_REFRESH_SECONDS`           | `5`   | seconds       | fixed     | How often the inbox reads an open draft again while it is being written, waits out its undo window or is being sent.    |

## Ai

| Name                               | Value   | Unit       | Scope     | Meaning                                                                                                                 |
| ---------------------------------- | ------- | ---------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| `TRIAGE_CONFIDENCE_MIN`            | `0.7`   | ratio      | workspace | Below this, a person picks the intent.                                                                                  |
| `DRAFT_MAX_REGENERATIONS`          | `1`     | attempts   | fixed     | Regenerations after a failed draft check.                                                                               |
| `THREAD_FULL_MESSAGES`             | `3`     | messages   | fixed     | Most recent messages always sent in full to the drafting model.                                                         |
| `EVIDENCE_TOP_K`                   | `5`     | snippets   | fixed     | Evidence snippets included in drafting context.                                                                         |
| `MEMORY_TOP_K`                     | `5`     | items      | fixed     | Workspace memory items retrieved for drafting.                                                                          |
| `AI_SPEND_ALERT_RATIO`             | `0.8`   | ratio      | workspace | Alert when spend reaches this share of a cap.                                                                           |
| `MODEL_CALL_TIMEOUT_SECONDS`       | `60`    | seconds    | fixed     | Longest wait for a model provider to answer one call before it counts as unavailable and may be retried.                |
| `MODEL_INVALID_OUTPUT_RETRIES`     | `1`     | attempts   | fixed     | Times a call is asked again when a model's structured output does not match its schema; then the call fails (CL-AI-03). |
| `MODEL_SPEND_WRITE_ATTEMPTS`       | `3`     | attempts   | fixed     | Tries at adding one call's cost to the workspace's monthly spend when another call changed it at the same moment.       |
| `TRIAGE_TEXT_MAX_CHARACTERS`       | `4000`  | characters | fixed     | Longest cleaned reply, and longest earlier email of ours, sent to the triage classifier; longer text is cut.            |
| `TRIAGE_SUMMARY_MAX_CHARACTERS`    | `300`   | characters | fixed     | Longest one-line summary the triage classifier may return.                                                              |
| `TRIAGE_LIST_MAX_ITEMS`            | `10`    | items      | fixed     | Most questions or proposed times the triage classifier may return for one reply.                                        |
| `TRIAGE_EVAL_ACCURACY_MIN`         | `0.85`  | ratio      | fixed     | Share of the triage evaluation set whose intent must be right for `pnpm verify` to pass (CL-AI-05).                     |
| `TRIAGE_EVAL_MIN_REPLIES`          | `150`   | replies    | fixed     | Fewest labelled replies a triage evaluation set may have.                                                               |
| `TRIAGE_EVAL_MIN_PER_INTENT`       | `5`     | replies    | fixed     | Fewest replies of each intent in a triage evaluation set.                                                               |
| `DRAFT_CONTEXT_MAX_CHARACTERS`     | `24000` | characters | fixed     | Longest drafting context (the ten layers as the model reads them); a longer one is trimmed in the documented order.     |
| `DRAFT_THREAD_MESSAGES_MAX`        | `20`    | messages   | fixed     | Most messages of a thread read into drafting context, newest first; older ones are left out.                            |
| `DRAFT_COLLEAGUE_THREADS_MAX`      | `5`     | threads    | fixed     | Most threads with colleagues at the same company summarised in drafting context.                                        |
| `DRAFT_LINE_MAX_CHARACTERS`        | `200`   | characters | fixed     | Longest one-line summary in drafting context, and longest claim or next step a draft may list.                          |
| `DRAFT_BODY_MAX_CHARACTERS`        | `4000`  | characters | fixed     | Longest reply draft body the drafting model may return.                                                                 |
| `DRAFT_CLAIMS_MAX`                 | `20`    | claims     | fixed     | Most claims one reply draft may list with their sources.                                                                |
| `DRAFT_REPLY_MAX_WORDS`            | `150`   | words      | workspace | Longest reply draft, for intents that get a full reply.                                                                 |
| `DRAFT_SHORT_REPLY_MAX_WORDS`      | `60`    | words      | workspace | Longest reply draft, for intents that get a short reply (not now, referral).                                            |
| `DRAFT_INSTRUCTION_MAX_CHARACTERS` | `500`   | characters | fixed     | Longest rewrite instruction a person may give for a draft.                                                              |
| `DRAFT_CHECK_EVAL_ACCURACY_MIN`    | `0.95`  | ratio      | fixed     | Share of the draft checker's evaluation set it must judge right for `pnpm verify` to pass (CL-AI-05).                   |
| `DRAFT_CHECK_EVAL_MIN_CASES`       | `50`    | cases      | fixed     | Fewest cases a draft checker evaluation set may have.                                                                   |

## Events

| Name                      | Value                            | Unit    | Scope     | Meaning                                                         |
| ------------------------- | -------------------------------- | ------- | --------- | --------------------------------------------------------------- |
| `RETRY_DELAYS_SECONDS`    | `[10, 30, 120, 600, 1800, 7200]` | seconds | fixed     | Retry schedule for retryable failures.                          |
| `OUTBOX_SWEEP_SECONDS`    | `60`                             | seconds | fixed     | Re-send outbox rows unsent for this long.                       |
| `DLQ_ALERT_MINUTES`       | `15`                             | minutes | instance  | Alert when a dead letter is older than this.                    |
| `QUEUE_LAG_ALERT_MINUTES` | `10`                             | minutes | instance  | Alert when a queue is this far behind.                          |
| `EVENT_RETENTION_DAYS`    | `365`                            | days    | workspace | How long events are kept.                                       |
| `EVENTS_PAGE_SIZE`        | `50`                             | rows    | fixed     | Most events or dead letters per page of the event explorer API. |

## Integrations

| Name                                 | Value | Unit       | Scope | Meaning                                                                                                                                                            |
| ------------------------------------ | ----- | ---------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `WEBHOOK_REPLAY_WINDOW_SECONDS`      | `300` | seconds    | fixed | Reject signed webhooks older than this.                                                                                                                            |
| `WEBHOOK_OUT_MAX_HOURS`              | `24`  | hours      | fixed | How long outgoing webhook deliveries are retried.                                                                                                                  |
| `WEBHOOK_OUT_TIMEOUT_SECONDS`        | `10`  | seconds    | fixed | How long one outgoing webhook delivery waits for an answer before it counts as failed.                                                                             |
| `WEBHOOK_ENDPOINTS_MAX`              | `10`  | endpoints  | fixed | Most webhook endpoints one workspace may add.                                                                                                                      |
| `WEBHOOK_DELIVERIES_PAGE_SIZE`       | `50`  | deliveries | fixed | Most deliveries per page of an endpoint's delivery log.                                                                                                            |
| `WEBHOOK_RETRIES_PER_SWEEP`          | `25`  | deliveries | fixed | Most webhook deliveries one run of the retry job tries again; the rest wait for the next minute's run.                                                             |
| `WEBHOOK_DELIVERY_RETENTION_DAYS`    | `30`  | days       | fixed | How long an outgoing webhook delivery (first attempt or replay) stays in the delivery log before the retention job deletes it, with any retry left for it (T-082). |
| `WEBHOOK_PURGE_WORKSPACES_PER_SWEEP` | `10`  | workspaces | fixed | Most workspaces one run of the webhook delivery retention job deletes old deliveries for; the rest wait for the next run.                                          |
| `API_KEYS_MAX`                       | `20`  | keys       | fixed | Most API keys (not revoked) one workspace may hold.                                                                                                                |
| `CRM_TIMEOUT_SECONDS`                | `15`  | seconds    | fixed | How long one call to a CRM (HubSpot) waits for an answer before it counts as unavailable.                                                                          |
| `CRM_PAGE_SIZE`                      | `100` | records    | fixed | Most records one CRM search page asks for (HubSpot's own maximum).                                                                                                 |
| `MCP_RATE_LIMIT_REQUESTS`            | `120` | requests   | fixed | Most MCP requests one person's agents may make in one MCP_RATE_LIMIT_PERIOD_SECONDS; the rest get 429.                                                             |
| `MCP_RATE_LIMIT_PERIOD_SECONDS`      | `60`  | seconds    | fixed | The window of the MCP rate limit (Cloudflare's rate limiting binding takes 10 or 60).                                                                              |

## Tracking

| Name                                    | Value          | Unit              | Scope     | Meaning                                                                                                                     |
| --------------------------------------- | -------------- | ----------------- | --------- | --------------------------------------------------------------------------------------------------------------------------- |
| `TRACKING_BLOCKED_COUNTRIES`            | `["FR"]`       | ISO country codes | instance  | Never track opens for recipients here.                                                                                      |
| `TRACKING_SUGGESTED_OFF_REGIONS`        | `["EU", "UK"]` | regions           | instance  | Regions where tracking defaults to off.                                                                                     |
| `TRACKING_RETENTION_DAYS`               | `365`          | days              | workspace | How long open and click events are kept.                                                                                    |
| `IP_TRUNCATE_V4_BITS`                   | `24`           | bits              | fixed     | IPv4 prefix kept before storage.                                                                                            |
| `IP_TRUNCATE_V6_BITS`                   | `48`           | bits              | fixed     | IPv6 prefix kept before storage.                                                                                            |
| `TRACKING_DOMAINS_MAX`                  | `5`            | domains           | fixed     | Most tracking domains one workspace may add.                                                                                |
| `TRACKING_DOMAIN_RECHECK_HOURS`         | `24`           | hours             | fixed     | How often an active or paused tracking domain's custom hostname and certificate are checked again.                          |
| `TRACKING_DOMAIN_PENDING_CHECK_MINUTES` | `5`            | minutes           | fixed     | How often a pending tracking domain is checked until its CNAME and certificate are active.                                  |
| `TRACKING_DOMAIN_CHECKS_PER_SWEEP`      | `10`           | domains           | fixed     | Most tracking domains one run of the check job checks (one Cloudflare call each); the rest wait for the next minute's run.  |
| `TRACKING_DOMAIN_REMOVED_KEEP_DAYS`     | `90`           | days              | fixed     | Days a removed tracking domain still answers its unsubscribe links (3x CAN-SPAM's 30), held from other workspaces (T-085).  |
| `TRACKING_USER_AGENT_MAX_CHARACTERS`    | `512`          | characters        | fixed     | Longest user agent kept with an open or click (F-047 reads it); the rest is cut.                                            |
| `TRACKING_PURGE_WORKSPACES_PER_SWEEP`   | `10`           | workspaces        | fixed     | Most workspaces one run of the tracking retention job deletes expired opens and clicks for; the rest wait for the next run. |
| `TRACKING_UNTRACKED_LINKS_MAX`          | `50`           | links             | fixed     | Most untracked links (URLs or prefixes) one workspace, campaign or step lists.                                              |
| `TRACKED_URL_MAX_CHARACTERS`            | `2048`         | characters        | fixed     | Longest link rewritten for click tracking (a longer one is left as written), and longest untracked link entry.              |
| `TRACKING_DELIVERY_BURST_SECONDS`       | `60`           | seconds           | fixed     | How soon after a message is sent an open through a privacy relay, or a click before any open, counts as a machine (F-047).  |
| `TRACKING_CLICK_BURST_SECONDS`          | `2`            | seconds           | fixed     | Clicks on different links of one message this close together are a machine (F-047).                                         |
| `TRACKING_ACTIVITY_EVENTS_MAX`          | `100`          | events            | fixed     | Most opens and clicks of one message the activity report lists, newest first.                                               |

## Budgets

| Name                    | Value  | Unit          | Scope | Meaning                        |
| ----------------------- | ------ | ------------- | ----- | ------------------------------ |
| `API_BUNDLE_MAX_KB`     | `3072` | KB compressed | fixed | API Worker bundle budget.      |
| `APP_INITIAL_JS_MAX_KB` | `250`  | KB gzip       | fixed | App initial JavaScript budget. |
| `INBOX_LIST_P95_MS`     | `300`  | ms            | fixed | Inbox list latency budget.     |
| `FILE_MAX_LINES`        | `300`  | lines         | fixed | Largest allowed source file.   |
