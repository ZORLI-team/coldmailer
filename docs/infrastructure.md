# Infrastructure

The Cloudflare resources staging runs on (decision D-020). Ids are not secrets. No token, variable or secret value appears here; those are set by a person in the dashboard (`docs/staging.md`).

> **Not created yet (CR-152).** The project's first staging, named `coldmailer-*`, is being retired by the owner. The repository no longer points at it, so no deploy from `main` can reach its database. The names below are for a new staging: create the resources, then put the D1 and KV ids here and in `apps/api/wrangler.jsonc`, in place of the zeros. Until then the API's deploy stops at its first step.

## Account

| Item               | Value                                           |
| ------------------ | ----------------------------------------------- |
| Account name       | ZORLI                                           |
| Account id         | `be03b15210dc28a9c12d2cf3f5b11b1c`              |
| workers.dev domain | `zorli.workers.dev`                             |
| Plan               | Workers Paid and R2 Paid (confirmed 2026-11-15) |
| R2                 | Enabled                                         |

Staging Workers will be reachable at `https://<worker-name>.zorli.workers.dev` (decision D-019).

## Resources

Binding names are proposals for T-008 (`apps/api/wrangler.jsonc`) and T-009 (`apps/api/src/events/queues.ts`); those tasks may settle on them.

| Name                              | Kind         | Id                                      | Proposed binding     | Status                         |
| --------------------------------- | ------------ | --------------------------------------- | -------------------- | ------------------------------ |
| `zorli-staging`              | D1 database  | `00000000-0000-4000-8000-000000000001`  | `DB`                 | to create |
| `zorli-staging`              | R2 bucket    | none (R2 buckets are addressed by name) | `BLOBS`              | to create |
| `zorli-staging-cache`        | KV namespace | `00000000000040008000000000000001`      | `CACHE`              | to create |
| `zorli-staging-mail`         | Queue        | not created yet | `QUEUE_MAIL`         | to create |
| `zorli-staging-ai`           | Queue        | not created yet | `QUEUE_AI`           | to create |
| `zorli-staging-send`         | Queue        | not created yet | `QUEUE_SEND`         | to create |
| `zorli-staging-research`     | Queue        | not created yet | `QUEUE_RESEARCH`     | to create |
| `zorli-staging-tracking`     | Queue        | not created yet | `QUEUE_TRACKING`     | to create |
| `zorli-staging-delivery`     | Queue        | not created yet | `QUEUE_DELIVERY`     | to create |
| `zorli-staging-system`       | Queue        | not created yet | `QUEUE_SYSTEM`       | to create |
| `zorli-staging-dead-letters` | Queue        | not created yet | `QUEUE_DEAD_LETTERS` | to create |
| `zorli_staging_metrics`      | Analytics Engine dataset | none (created by Cloudflare on the first write) | `METRICS` | appears after the first deploy writes to it |

The Workers themselves, `zorli-api` and `zorli-app`, are deployed by T-072 (docs/staging.md); they are not resources to create by hand. The Analytics Engine dataset needs no command: the first point the API writes creates it.

The seven topic queues are the topics of F-005. Each topic queue's consumer will name `zorli-staging-dead-letters` as its `dead_letter_queue` in `wrangler.jsonc` (T-009); that is set by the consumer binding, not on the queue itself.

## Created by Cloudflare on deploy

Nobody creates these by hand: Cloudflare makes them when the API Worker is first deployed from the `staging` environment of `apps/api/wrangler.jsonc` (`pnpm run deploy`, docs/deploy.md).

| Name | Kind | Belongs to |
| --- | --- | --- |
| `MailboxCoordinator` | Durable Object namespace (SQLite, migration `v1`) | `zorli-api`, binding `MAILBOX_COORDINATOR` |
| `WorkspaceLive` | Durable Object namespace (SQLite, migration `v2`) | `zorli-api`, binding `WORKSPACE_LIVE` |
| `zorli-staging-sequence` | Workflow (class `SequenceWorkflow`) | `zorli-api`, binding `SEQUENCE_WORKFLOW` |
| `PersonaBuilder` | Durable Object namespace (SQLite, migration `v3`) | `zorli-api`, binding `PERSONA_BUILDER` |
| `zorli-staging-research-workflow` | Workflow (class `ResearchWorkflow`) | `zorli-api`, binding `RESEARCH_WORKFLOW` |
| `BROWSER` | Browser Run binding (no resource of its own; billed to the account, Workers Paid) | `zorli-api` |
| `AI` | Workers AI binding (no resource of its own; billed to the account) | `zorli-api` |
| Consumers of the eight `zorli-staging-*` queues | Queue consumers (worker `zorli-api`) | the queues above |
| `* * * * *` | Cron Trigger | `zorli-api` |

## Recreate for a self-hoster

Do not copy the resources above by hand: `apps/api/wrangler.jsonc` and its `staging` environment name this project's staging resources, and a deploy from it reaches staging. Self-hosters run `node scripts/setup-cloudflare.mjs`, which creates every resource in their own account and writes `wrangler.self-host.jsonc`; follow docs/self-hosting/README.md (step 3).
