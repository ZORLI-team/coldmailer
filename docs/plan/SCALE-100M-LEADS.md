# Scaling to 100 million leads: review and plan

19 December 2026 · branch `main` at `9b44a3c` (after PR #30) · status: **proposal, not scheduled**

This is a review of how the system would behave with 100 million leads across all workspaces, and what would have to change. Nothing here is a task yet. The work will come later as change requests and tasks in `TASKS.md`. Until then, `FEATURES.md`, `TASKS.md` and `DECISIONS.md` remain the contract, and agents working on a task should not act on this file.

**Measured again on 26 December 2026 (CR-229).** [What was measured](#what-was-measured-on-26-december-2026) has real sizes and times, and corrects the estimates below where they differ.

## Summary

The current design serves a few customers with tens of thousands of leads each. It cannot reach 100 million leads. The first wall is the database: every workspace shares one D1 database, which is capped at 10 GB and runs one query at a time. The instance would fill at about 230,000 fully worked leads across all customers combined, or about 15 million leads that are only imported (measured; first estimated at 6 million).

After the database, the limits are the shared Workers AI rate limit, the human review step, import size, and a set of small per-minute sweeps. Sending volume is limited by design (human-volume pacing). That limit should be explained to users, not removed.

Much of the design already scales: keyset paging, one coordinator per mailbox, email bodies in R2, idempotent handlers, batched fan-out, and results built from counters.

## What was measured on 26 December 2026

The product's own queries ran on databases with the real schema and made-up data, in SQLite on one computer. They were not run on Cloudflare, so times there will differ; what matters is whether a time grows with the data. Event rows (60 per worked contact) are an assumption.

**Size.** One D1 database holds 10 GB, and that cannot be raised.

| Contacts | Per contact | Fit in one database | 100M need |
| --- | ---: | ---: | ---: |
| Imported only, with their companies | 0.67 KB | about 15 million | 67 GB |
| Researched, written to and emailed | 28 KB | about 350,000 | 2.8 TB |

About three quarters of a worked contact is event log rows. Message text in the search index and quoted evidence come on top.

**Time.**

| What | 1M contacts | 10M contacts | Grows |
| --- | ---: | ---: | --- |
| Companies, first page | 13 ms | 6 ms | no |
| Companies, a page in the middle | 5 ms | 3 ms | no |
| People, first page (CR-229) | 12 ms | 8 ms | no |
| Review queue, first page (CR-229; 4,560 ms before) | 26 ms | not measured | no |
| Companies, `include=total` | 39 ms | 200 ms | with every company |
| Companies, search with no match (CR-230; 0.5 s before) | 1 ms | not measured (3.9 s before) | no |
| People, search by exact address (CR-230; 1.9 s before) | 4 ms | not measured (24 s before) | no |
| People, search for a name everyone has (CR-230) | 9 ms | not measured | no |
| People, search for two letters nobody has (CR-235; 1.1 s before) | 0.16 s | not measured | slowly, with every person |
| Deleting a person (CR-235; 0.6 s before) | 0.2 s | not measured | with every contact written to |
| Import, preview of 1,000 rows | 92 ms | not measured | no |
| Stage counts on **Home**, **Companies** and **People** (CR-230; 47 s before) | 0.1 s | not measured | slowly, with every person |
| People at one stage (CR-230; 44 s before) | 3 ms | not measured | no |
| Export, a page in the middle (CR-230; 0.6 s before) | 2 ms | not measured | no |
| Import, save 1,000 rows (CR-230; 0.26 s before) | 0.36 s | not measured | no |

D1 stops a query at 30 seconds and runs one at a time, so a slow one holds up every customer.

**Fixed in CR-229:** queries that read every running enrolment for each person or company (People, the review queue, the stage counts), seven missing indexes, and the event log's daily delete, which ran as one statement for the whole backlog.

**Fixed in CR-230:** SCALE-12, SCALE-13 and SCALE-14 below, and the processed marks of SCALE-2. Working out the stages of 1M imported contacts, once, took about a minute here at full speed; the every-minute job does at most 10,000 changes a minute for each workspace, so about 35 minutes after such an import. The new indexes add about 0.23 KB per contact.

**Fixed in CR-231 to CR-235:** older events in file storage (SCALE-2), imports of 50,000 rows in the background (SCALE-5), research that goes on until none waits (SCALE-8), exports without a size limit (SCALE-10), and the last searches and deletions that read every row.

## Assumptions

- 100M contacts at about 33M companies (`MAX_CONTACTS_PER_COMPANY` = 3).
- 3-step sequences, so about 300M sent emails.
- A 3% reply rate, so about 3M replies.
- Row sizes are estimated from the schema in `packages/db/src/schema/` and the text caps in `CONSTANTS.md` (brief up to 1,000 characters, snippets up to 300, page text up to 6,000). Real sizes depend on the data.
- Cloudflare limits as published in December 2026 (sources at the end).

## How 100M leads would flow

| Stage | Volume | What limits it |
| --- | --- | --- |
| 1. Import | 100M contacts | `IMPORT_ROWS_MAX` = 1,000 rows per CSV, so about 100,000 uploads. No bulk import or bulk API. |
| 2. Research | 33M companies | About 6 model calls and up to 8 page reads per company, so about 200M AI calls. Workers AI allows 300 text-generation calls a minute per account: about 15 months. |
| 3. Review | 100M first emails | A person approves each one. At 10 seconds each that is about 280,000 hours, roughly 140 people for a year. Strong ones can be approved by a checklist (CR-241). |
| 4. Send | 300M emails | `DAILY_CAP_WARMED` = 30 a day per mailbox. One year needs about 27,000 warmed mailboxes on 9,000 or more domains (`MAX_MAILBOXES_PER_DOMAIN` = 3). |
| 5. Sync and store | 300M+ messages | Raw mail is about 2 TB in R2. Each message adds D1 rows for messages, threads, inbox and search. |
| 6. Replies | About 3M | Triage, a draft (often a rewrite) and a person's approval each: about 9M AI calls plus people's time. |
| 7. Events | About 7B rows a year | Every change writes an outbox event, plus a processed mark per handler. Both are kept `EVENT_RETENTION_DAYS` = 365 days in the same D1 database. |

## Estimated D1 size at 100M leads

| Tables | Rows | Size |
| --- | --- | ---: |
| contacts, contact_emails | 100M + 100M | 85 GB |
| companies, fit_scores | 33M + 33M | 26 GB |
| research_briefs | 33M | 132 GB |
| evidence (up to 12 quotes per company) | 400M | 200 GB |
| angles, angle_reviews | 100M + 100M | 310 GB |
| enrollments | 100M | 120 GB |
| messages (3 steps and replies) | 303M | 212 GB |
| threads, thread_participants, inbox_threads | 100M + 200M + 100M | 120 GB |
| Search index (FTS5 keeps every body) | 303M | 454 GB |
| outbox_events and processed_events, 365 days | about 7B | 1,190 GB |
| model_usage | about 500M | 150 GB |
| Results tables | about 500M | 125 GB |
| **Total with indexes (about 1.4 times)** | **about 10B rows** | **about 4.4 TB** |

That is about 44 KB per fully worked lead, against a 10 GB cap per database and 1 TB per account (raisable on request).

Outside D1, at the same scale:

- **R2:** about 2 TB of raw mail, plus about 20 TB of cached pages a month (8 per company, cached `PAGE_CACHE_DAYS` = 30). That costs storage, not speed.
- **Queues:** fine. 5,000 messages a second per queue, and events carry ids only, far under the 128 KB message limit.
- **Workflows:** watch the start rate. There is one `SequenceWorkflow` per enrolment, and starts are capped at 100 a second per Workflow, so 100M enrolments take about 12 days to start. Up to 2M instances can queue and 50,000 run at once.
- **Durable Objects:** fine. There is one `MailboxCoordinator` per mailbox, so sending and sync spread out. `WorkspaceLive` is one per workspace and could run hot for a very large team.
- **KV:** fine. It holds short caches only.

## Bottlenecks, in the order they break

Severity: **Blocker** stops the product before 100M. **High** badly hurts users at scale. **Medium** lags or degrades. **By design** is a deliberate limit to explain, not fix.

### SCALE-1 · Blocker · One D1 database for all customers

- **What breaks:** the database fills its 10 GB cap at about 230,000 fully worked leads across every workspace. D1 runs one query at a time per database (roughly 1,000 simple queries a second), so one customer's big import or research batch slows everyone's inbox and handlers. When the queue fills, D1 answers "overloaded".
- **Who feels it:** everyone at once. The inbox and lists slow down, then writes fail instance-wide. A send that cannot record itself stops.
- **Fix:** give each workspace its own D1 database. Cloudflare allows up to 1M databases per account, with 100,000 included. `ScopedRepository` (`db.forWorkspace(workspaceId)`) is already the seam. Keep a small instance database for the workspace directory, suppressions, provider apps and instance settings. Move cold data (old evidence, old messages' metadata, events) to R2. Very large workspaces may later need a second split, by time.
- **Which kind of database (26 December):** a Worker can hold about 5,000 D1 bindings, and each new one needs a deploy. A SQLite Durable Object per workspace has the same 10 GB, no limit on their number and no binding or deploy for each. It needs a D1-shaped layer under `ScopedRepository`, migrations that run when an object wakes, and its own backups and exports. One workspace past 10 GB needs parts of its own, split by company so a company's people, research and enrolments stay together.
- **Touches:** `packages/db` repository and migrations runner, `wrangler.jsonc` (bindings or the D1 HTTP API for dynamic databases), provisioning (create a database on `workspace.created`), cross-workspace sweeps in `src/cron/`.

### SCALE-2 · Fixed in CR-231 · Blocker · The event log is kept 365 days in D1

**Done in CR-230 and CR-231.** Processed marks are kept `EVENT_MARK_RETENTION_DAYS` = 30 days. Events stay in D1 for `EVENT_LIVE_DAYS` = 30 days and then move to files in R2 until they are 365 days old, readable in the event log, over the API and in exports. A worked contact keeps about 7 KB in D1 once its events have moved, instead of 28 KB. For each workspace up to 1.2 million events move a day.

- **What breaks:** outbox events, plus one processed mark per handler, are the largest data in the system: about 1.2 TB at this scale.
- **Who feels it:** admins and the instance operator. The database fills even when nobody sends more.
- **Fix:** keep `processed_events` only for the retry window (days, not a year). Keep `outbox_events` 30 days in D1 and archive older ones to R2 (or Logpush) for the event explorer and audits. Lower `EVENT_RETENTION_DAYS` for D1 and add an archive retention constant.
- **Touches:** `src/cron/event-retention.ts`, the event explorer reads, `CONSTANTS.md`.

### SCALE-3 · Blocker · One AI rate limit shared by the whole account

**No longer applies.** The built-in AI was removed (CR-186): each customer's own agents do this work.

- **What breaks:** Workers AI allows 300 text-generation calls a minute per account by default (20 for models that need the Paid plan). Research (extract, fit, contacts, angles), triage, drafting and the commitment suggestion on every sent message (CR-131) all share it.
- **Who feels it:** every customer. Research queues stall, and reply drafts arrive late, which is worse than slow research.
- **Fix:**
  - Put a scheduler in front of every model call, with priorities (replies, then research, then suggestions) and a fair share per workspace.
  - Skip the commitment suggestion model on templated cold sequence steps, where the rules have already read the text.
  - Merge extract and fit into one structured call where quality allows.
  - Prefer customer keys (Anthropic, OpenAI or compatible) when a workspace has them, and ask Cloudflare for a higher limit.
- **Touches:** `src/features/models/`, `packages/adapters/src/models/`, the research steps, `src/features/accounts/` suggestions.

### SCALE-4 · High · The search index lives in D1

- **What breaks:** the FTS5 index `inbox_search` holds every message body, about 450 GB here. The text is cleared from `inbox_search_documents` but stays in the index. A common word can match millions of threads before the page limit applies.
- **Who feels it:** team inbox users. Search slows, then times out at D1's 30-second query cap.
- **Fix:** index only inbound mail and the last 12 months, or move search to a per-workspace index. A per-workspace D1 (SCALE-1) keeps each index small.

### SCALE-5 · Mostly fixed in CR-232 · High · Importing 1,000 rows at a time

**Since CR-232** one file or list holds up to `IMPORT_FILE_ROWS_MAX` = 50,000 rows. It is read once and imported in the background, 1,000 rows at a time, with progress and a report; the same endpoint serves agents and CRM sync. 100M contacts are then about 2,000 files. A larger file needs an upload straight to R2, past the 10 MB a request may hold.

- **What breaks:** 100M contacts means about 100,000 uploads (`IMPORT_ROWS_MAX` = 1,000, `IMPORT_CSV_MAX_CHARACTERS` = 2M), with dedupe and do-not-contact checks repeated in each.
- **Who feels it:** founders and agencies with big lists. They spend hours uploading and end up with duplicates across files.
- **Fix:** add a bulk import. The file is uploaded to R2, then a queue job processes it in chunks with progress and a final report. Add an API endpoint for CRM sync.

### SCALE-6 · Partly done in CR-185 and CR-241 · High · A person approves every first email

- **What breaks:** about 280,000 hours of review for 100M angles. Autopilot is described in REFERENCE.md but not built (CR-138).
- **Who feels it:** reviewers and agency clients. The review queue never empties, so campaigns never reach their list.
- **Since then:** groups of similar first emails can be approved together (CR-185), and a checklist approves strong ones without a person, at most `AUTO_APPROVE_PER_DAY_MAX` a day for each workspace (CR-241).
- **Fix:** raise the daily limit of automatic approval once results show it is safe. Make review keyboard-first. Reply approval stays human by default.

### SCALE-7 · Held since CR-191 · High · Stop-on-reply depends on a healthy D1

- **What breaks:** before each step, the reply check (`features/sequences/replies.ts`) reads stored messages. If sync or ingest is slowed by an overloaded database, a step can send before the reply is stored.
- **Who feels it:** prospects who already replied get another email. That breaks the product's core promise.
- **Already held (CR-191):** a follow-up waits while its mailbox was last read more than `INBOX_UNREAD_HOLD_MINUTES` = 45 minutes ago, which is three missed catch-up syncs (`features/sequences/inbox-gate.ts`). This review first missed it. A first email has no reply to miss, so it is not held.
- **Left:** give sync and ingest priority over bulk work, and alert on sync lag per mailbox. Both follow from a database per workspace (SCALE-1).

### SCALE-8 · Partly fixed in CR-233 · Medium · Research runs 3 at a time per persona

**Since CR-233** a request can go on until no company waits, so nobody has to ask again every 100. The pace is unchanged: three runs at a time for each persona. Since CR-186 a run only reads pages and hands the rest to the customer's agents, so their speed decides how long a list takes.

- **What breaks:** each persona has one running batch of `RESEARCH_BATCH_MAX_COMPANIES` = 100, run `RESEARCH_BATCH_CONCURRENCY` = 3 at a time. If a run takes a minute, that is about 4,000 companies a day per persona, and someone must click "Research the rest" again every 100.
- **Who feels it:** founders. A list of 1M companies takes most of a year.
- **Fix:** let batches continue on their own until the list is done. Raise concurrency by plan, and run a fair scheduler across workspaces, sharing the AI budget from SCALE-3.

### SCALE-9 · Medium · Per-minute sweeps with small caps

- **What breaks:** the every-minute Cron Trigger works through small fixed batches:
  - `DOMAIN_CHECKS_PER_SWEEP` = 3
  - `TRACKING_DOMAIN_CHECKS_PER_SWEEP` = 10
  - `APPROVAL_REMINDERS_PER_SWEEP` = 50
  - `WEBHOOK_RETRIES_PER_SWEEP` = 25
  - `WEBHOOK_PURGE_WORKSPACES_PER_SWEEP` and `TRACKING_PURGE_WORKSPACES_PER_SWEEP` = 10

  That is fine for 100 customers, but hours or days behind at 10,000.
- **Who feels it:** admins (stale DNS status blocks sending late), reviewers (late reminders) and webhook receivers (late retries).
- **Fix:** scale each cap with its backlog, or queue one message per due item (with `delaySeconds`) instead of sweeping.

### SCALE-10 · Fixed in CR-234 · Medium · Exports are capped at 1 GB

**Since CR-234** an export is as many zips as it needs, `EXPORT_FILE_ROWS` (250,000) rows or `EXPORT_FILE_BYTES` (256 MiB) of text each, with no total limit. Each zip is its own queue message: about 700 of the 1,000 D1 queries a Worker run may make, and about 5 seconds of CPU. Exporting 1M contacts with their history is tens of zips.

- **What breaks:** `EXPORT_MAX_BYTES` = 1 GB. A large workspace cannot export everything, and a data-rights export must be complete.
- **Who feels it:** workspace owners and their legal requests.
- **Fix:** export table by table to R2 in parts, with no total cap, and link the parts.

### SCALE-11 · By design · Sending is human volume

- **What it means:** 30 a day per warmed mailbox, 3 mailboxes per domain, and `CAMPAIGN_MAILBOXES_MAX` = 20 mailboxes per campaign, so one campaign tops out at 600 a day. 100M leads need about 27,000 warmed mailboxes for a year.
- **Who feels it:** users who expect blasts.
- **Fix:** keep the limit, since it protects deliverability. Show a time-to-finish forecast on the campaign screen so expectations are right. Consider a higher per-campaign mailbox cap for agency plans.

### SCALE-12 · Fixed in CR-230 · Blocker · Stages are worked out from every person, each time

- **What breaks:** **Home**, **Companies** and **People** count everyone at each stage by working out each person's stage from about 20 lookups. That is about 50 seconds at 1M contacts, past D1's 30-second limit, and it holds up every other query while it runs. People at one rare stage take as long.
- **Who feels it:** everyone on the instance, from a few hundred thousand contacts.
- **Fix:** keep each person's and company's stage in a column that events update, with an index and counters, as Results does.
- **Touches:** `packages/db/src/repository/places.ts`, `apps/api/src/features/places/`.

### SCALE-13 · Fixed in CR-230 · High · Search reads every row

- **What breaks:** searching companies and people compares the text with every row: 4 seconds for companies and 24 for people at 10M contacts. Agents use the same search.
- **Fix:** look up an exact address or domain by its index first, and give names an index of their own (by prefix, or full text per workspace).

### SCALE-14 · Fixed in CR-230 · High · The workspace export slows down with each page

- **What breaks:** `features/data-rights/export.ts` pages with OFFSET. A page in the middle of 1M contacts takes 0.6 seconds and there are 2,000 of them, in one queue message.
- **Fix:** page by a unique index of each table, in one queue message per part (with SCALE-10).

## Who it affects

| Who | What they feel |
| --- | --- |
| Prospects | Stop-on-reply and unsubscribe must hold under load. They are most at risk from a slow D1 (SCALE-7). |
| Founders | Import limits, research speed and review time decide how fast a list becomes outreach (SCALE-5, 6, 8). |
| Teams and agencies | Shared inbox speed and search, review queues, and many mailboxes per workspace (SCALE-1, 4, 6). |
| Reviewers | Approval volume is the human bottleneck, and reminders lag when sweeps fall behind (SCALE-6, 9). |
| Workspace admins | DNS checks, exports and mailbox health status go stale under sweep backlogs (SCALE-9, 10). |
| Instance operator | One shared database and one AI quota mean every customer's growth affects everyone. AI and storage cost grow with them (SCALE-1, 2, 3). |

## Already built to scale

- **Keyset paging on every list.** With `cursor`, page 1,000 costs the same as page 1. Only the deprecated `offset` and `page` fields still use OFFSET.
- **One coordinator per mailbox.** Sending, pacing and sync spread across Durable Objects.
- **Bodies kept out of D1.** Raw mail is in R2, queues carry ids, and the search copy is cleared after indexing.
- **Idempotent handlers.** Retries and redeliveries never double-send or double-count.
- **Batched fan-out.** Campaign wakes go 200 enrolments a message (`CAMPAIGN_FANOUT_BATCH_SIZE`), and event purges spread across an hour.
- **Results from counters.** Result pages read counters kept by events and never scan mail.
- **D1's 100-parameter limit is handled.** Long id lists use `json_each` (`inJsonList`), not `IN (...)`.

## Suggested order

Changed on 26 December 2026.

1. Done in CR-230: stored stages (SCALE-12), search indexes (SCALE-13) and exports (SCALE-14).
2. Done in CR-231: events stay in D1 for 30 days, with the older ones in R2 (SCALE-2). One database then holds about three times as many worked contacts.
3. Give each workspace its own database (SCALE-1), and split a workspace that outgrows one. This lifts the 10 GB wall and keeps one customer from slowing the others.
4. Stop-on-reply already holds follow-ups while a mailbox's sync is stale (CR-191, SCALE-7).
5. Bulk import through R2 and a queue is done in CR-232 (SCALE-5). Batches that continue on their own are done in CR-233 (SCALE-8). Exports in parts are done in CR-234 (SCALE-10).
6. Move search to an index per workspace (SCALE-4, 13), replace small per-minute sweeps with queued due items, and add the campaign forecast (SCALE-9, 11).

Each step becomes a change request in `CHANGE-REQUESTS.md` and then tasks in `TASKS.md` when it is picked up. Step 1 also needs a decision in `DECISIONS.md` (database per workspace, and how migrations run across many databases).

## Sources

- [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/): 10 GB per database, one query at a time, 100 bound parameters, 30-second queries.
- [D1 query result size](https://developers.cloudflare.com/changelog/post/2026-10-30-query-result-size-limit/): 50 MB for one query since 4 November 2026.
- [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/): 10 GB for each SQLite object, any number of objects.
- [Workers AI limits](https://developers.cloudflare.com/workers-ai/platform/limits/): text generation 300 requests a minute per account by default.
- [Queues limits](https://developers.cloudflare.com/queues/platform/limits/): 5,000 messages a second per queue, 128 KB messages.
- [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/): 100 starts a second per Workflow, 2M queued, 50,000 running.
