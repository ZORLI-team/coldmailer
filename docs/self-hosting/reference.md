# Self-hosting reference

Details behind the [setup guide](README.md). You do not need this page to set up an instance.

## What is in your Cloudflare account

An instance is two Workers: `<prefix>-api` (the API and its background jobs) and `<prefix>-app` (the web app). The setup script creates what they use:

| Resource        | Name                                                                                               | Bound as                                 |
| --------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| D1 database     | `<prefix>`                                                                                         | `DB`                                     |
| R2 bucket       | `<prefix>`                                                                                         | `BLOBS`                                  |
| KV namespace    | `<prefix>-cache`                                                                                   | `CACHE`                                  |
| Queues          | `<prefix>-mail`, `-ai`, `-send`, `-research`, `-tracking`, `-delivery`, `-system`, `-dead-letters` | `QUEUE_*`                                |
| Vectorize index | `<prefix>-memory` (768 dimensions, cosine: Workers AI's default embedding model)                   | `VECTORIZE`                              |
| AI Gateway      | `<prefix>`                                                                                         | entered in the app (Settings, AI models) |

Cloudflare itself creates the rest when the API Worker is first deployed: the Durable Object namespaces `MailboxCoordinator`, `WorkspaceLive` and `PersonaBuilder`, the Workflows `<prefix>-sequence` and `<prefix>-research-workflow`, the queue consumers, the every-minute Cron Trigger, and the Analytics Engine dataset `<prefix>_metrics` (on its first write). Workers AI and Browser Run are bindings with nothing to create. The rate limiters (`MCP_RATE_LIMITER` for MCP, since CR-144 `API_RATE_LIMITER` and `PUBLIC_RATE_LIMITER` for the REST API, and since CR-185 `TASK_AGENT_RATE_LIMITER` for one agent's calls about tasks) also need nothing created, but Cloudflare keeps their counters per `namespace_id` across the whole account, so the script gives each prefix and limiter its own six-digit id, derived from the prefix (the same on every run): two instances in one account never share rate limits, and neither shares staging's.

`MASTER_KEY` is the only secret set by hand. Everything else is worked out by the Workers or entered on the setup page ([configuration.md](../configuration.md)).

## What `--deploy` runs

1. `pnpm --filter @ce/api run deploy:self-host`: applies every pending D1 migration to your database, and only if that succeeds deploys the API Worker. A new version never runs against an older schema.
2. `pnpm --filter @ce/app build`, then `pnpm --filter @ce/app run deploy:self-host`: builds the web app and deploys it.

It then lists the Durable Object namespaces and Workflows the deploy created and says whether `MASTER_KEY` is set.

## AI Gateway logging

The gateway carries calls to any outside model provider a workspace adds. The script creates it with logging off, because prompts carry email bodies and a data-rights erase cannot reach the gateway's logs. A gateway made by an earlier version of the script has logging on: turn it off in that gateway's settings in the Cloudflare dashboard.

## Why there is no "Deploy to Cloudflare" button

Cloudflare's one-click button deploys one Worker from one folder that holds everything it needs. Zorli is two Workers built from shared packages in one repository, which the button does not support yet, so `node scripts/setup-cloudflare.mjs --deploy` is the one command that does the same job.

## Archived workspaces

When BuildBase deletes a workspace, Zorli archives it: nobody can act in it, its background work stops and its mailbox credentials are revoked and wiped at once. Everything else (contacts, threads, campaigns, the audit log, raw messages and exports in R2) is kept untouched for `ARCHIVED_WORKSPACE_RETENTION_DAYS` (90 days), so an archive made by mistake can still be undone from a database restore without losing data. After that, the `archived_workspace_purge` job of the every-minute Cron Trigger deletes the workspace's rows (up to `ARCHIVED_WORKSPACE_PURGE_ROWS` per table per run, each workspace visited once an hour), its objects under `raw/<ws_id>/` and `exports/<ws_id>/` in R2, and finally its record, writing an instance audit entry `workspace.purged`. The do-not-contact list keeps the addresses that opted out. Nothing needs setting up: the job runs with the existing Cron Trigger. To keep data longer, take a copy first ([operations/restore.md](../operations/restore.md)).

## Automated checks and recent sign-in

Some changes need a recent sign-in (saving the webhook secret, the agent client, provider keys, an export): the API only accepts them from a session started by a person's own sign-in within the last few minutes. A session from BuildBase's org-token exchange (`POST /api/v1/public/token/exchange`, what `pnpm e2e:live` and other scripts use) has no sign-in time (`signedInAt` is null), so it can never perform these changes: a script or agent gets `auth.recent_sign_in_required`, and only a person in a browser can do them.
