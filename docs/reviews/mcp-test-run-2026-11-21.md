# MCP test run, 2026-11-21

Every Zorli MCP tool group was exercised on staging (`coldmailer-app.zorli.workers.dev`) by an agent connected as the workspace admin, using clearly marked test data. Nothing was sent: the only mailbox is the owner's Gmail, and launching a campaign is a person's click.

## Test data created on staging

| Item     | Name / id                                                        | State                                                        |
| -------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| Offer    | TEST – Acme Analytics, `ofr_01M7YS5NKWMV9KAC8PSBQQV4GQ`           | Created                                                      |
| Sequence | TEST – 3-step intro sequence, `seq_01M7YS64BYC5KD6R20YXNWXN6J`    | Created (day 0, +3, +5; uses `{{first_name}}`, `{{company}}`) |
| Domain   | example.com, `dom_01M7YS7AX1HQ0V3JAG5MS0BQ1X`                     | Failing (MX null, DKIM revoked), sends paused: a good fixture for the failing state |
| Import   | `test-companies.csv`, `cor_01M7YS7P3Z4ZASBJ3AH6C6HPBK`            | 5 companies, 5 contacts, all on `*.example.com`              |
| Mailbox  | existing Gmail, `mbx_01M7YRHJADB2X06CNMR9NDPG04`                  | Connected (not created by the test)                          |
| Persona  | none                                                             | **Blocked** by bug 1                                         |
| Campaign | none                                                             | **Blocked**: needs a persona                                 |

Everything is prefixed `TEST –` or `Test Co` so it can be archived later.

## Findings

### 1. `create_persona` and `update_persona` were unusable over MCP (fixed, CR-113)

Both tools listed an empty input schema, `{"type":"object","additionalProperties":true}`, so an agent could not send a persona at all (its argument arrived as a string and was refused). 99 of the 101 tools were fine.

- Cause: `@buildbase/sdk/mcp` turns each tool's Zod input into JSON Schema with `z.toJSONSchema` in output mode. When that throws, it logs and silently lists the empty schema. The persona's `why` note used `.transform(...)` (blank to null), which output-mode JSON Schema cannot represent.
- Fix: `.overwrite(...)` instead of `.transform(...)` in `apps/api/src/features/personas/http/schemas.ts`. Same value and type (`string | null`), so the HTTP API behaves as before.
- Guard: `apps/api/src/mcp/tools/schemas.test.ts` fails if any outreach tool lists a schema without properties. It fails without the fix and passes with it.
- To do: redeploy staging. Then re-run: create a test persona, then a draft campaign from the test offer, sequence and Gmail.

### 2. The template library is empty on staging (needs data, not code)

`list_persona_templates` and `list_sequence_templates` return nothing. The library lives in BuildBase Collections (`persona-templates`, `sequence-templates`), which only `seedDemo()` stocks locally (T-079). Staging has none, so `start_persona_from_template` and `start_sequence_from_template` cannot be tested. Action: stock the staging Collections, for example with the demo library in `packages/testing/src/seed/demo/library-templates.ts`.

### 3. The workspace has no plan and 0 credits (needs a person)

`list_workspaces` shows `planSlug: null`, `standing: none`, `creditBalance: 0`. Write tools still worked, but anything that runs a model is untestable: `message_persona_builder`, `draft_offer_from_url`, `search_discovery`, research and fit scoring after an import, and `rewrite_draft`. Action: give the staging workspace a test plan and credits in BuildBase.

### 4. The SDK fails silently on a bad schema (upstream)

The SDK's fallback hides the error from everyone except the server log. Ask BuildBase to refuse such a tool when the server starts (or to convert with `io: "input"`, which is also the right view for an agent's arguments). Our new test covers this repo in the meantime.

### 5. Reserved test domains are accepted (minor, decide)

`add_domain` accepted `example.com` and the import accepted `*.example.com` contacts. Harmless (the domain fails its checks and pauses sends), but a reserved domain (RFC 2606) could be flagged at add or import time. Product decision; no change made.

### 6. Branches are far apart (process)

`main` is at T-001, while staging runs the T-089 work on `claude/cool-allen-j9wuhm`. This fix is on `claude/brave-einstein-vy0krs`, on top of that branch. Merge order: `cool-allen` first, then this one (or merge this into `cool-allen`).

## Not yet tested (needs inbox data or a person)

- Inbox and drafts: `list_threads`, `get_thread`, `get_thread_draft`, `create_reply_draft`, `rewrite_draft`, `queue_reply_for_approval`. There are no threads until mail arrives in the connected Gmail.
- Campaign lifecycle: `create_campaign`, `update_campaign`, `pause_campaign`, `archive_campaign`, `get_results`. Blocked on the persona until the redeploy.
- Review queue: `list_review_queue` needs researched contacts, which needs credits.

## Next run checklist

1. Redeploy staging with CR-113.
2. Stock the template Collections; give the workspace a plan and credits.
3. `create_persona` (TEST), then `create_campaign` with the test offer, sequence and Gmail (draft only).
4. Send one email from another address to the Gmail to create a thread; exercise the inbox and draft tools.
5. Archive all `TEST –` items.
