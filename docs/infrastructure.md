# Infrastructure

The Cloudflare resources staging runs on, created by T-076 with the owner's token (decision D-020). Ids are not secrets. No token, variable or secret value appears here; those are set by a person in the dashboard (`docs/staging.md`).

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
| `coldmailer-staging`              | D1 database  | `c872d2fa-5de9-4e2d-8461-ede5d296157f`  | `DB`                 | created (location hint `weur`) |
| `coldmailer-staging`              | R2 bucket    | none (R2 buckets are addressed by name) | `BLOBS`              | created                        |
| `coldmailer-staging-cache`        | KV namespace | `d4f5f3a170db4e7595e0c293d4137eee`      | `CACHE`              | created                        |
| `coldmailer-staging-mail`         | Queue        | `9cecce04016747d39ef24e8eb92750e3`      | `QUEUE_MAIL`         | created                        |
| `coldmailer-staging-ai`           | Queue        | `3415a6f9241e4dddbee03ba4befeaaac`      | `QUEUE_AI`           | created                        |
| `coldmailer-staging-send`         | Queue        | `f1a7b8b86aca4f3ea76c24497277e273`      | `QUEUE_SEND`         | created                        |
| `coldmailer-staging-research`     | Queue        | `4574b50b11e54f94beece859182a1168`      | `QUEUE_RESEARCH`     | created                        |
| `coldmailer-staging-tracking`     | Queue        | `3f97c2a0f37f438a8c852963b7fccdea`      | `QUEUE_TRACKING`     | created                        |
| `coldmailer-staging-delivery`     | Queue        | `a03bc11f68814eb2adb8936a18e618be`      | `QUEUE_DELIVERY`     | created                        |
| `coldmailer-staging-system`       | Queue        | `25e6796a26cd4236aed75fbf7c2fc012`      | `QUEUE_SYSTEM`       | created                        |
| `coldmailer-staging-dead-letters` | Queue        | `f87e646a4ad14c5da27da1450d7b9b32`      | `QUEUE_DEAD_LETTERS` | created                        |
| `coldmailer_staging_metrics`      | Analytics Engine dataset | none (created by Cloudflare on the first write) | `METRICS` | bound by T-008; appears after the first deploy writes to it (T-072) |

The Workers themselves, `coldmailer-api` and `coldmailer-app`, are deployed by T-072 (docs/staging.md); they are not resources to create by hand. The Analytics Engine dataset needs no command: the first point the API writes creates it.

The seven topic queues are the topics of F-005. Each topic queue's consumer will name `coldmailer-staging-dead-letters` as its `dead_letter_queue` in `wrangler.jsonc` (T-009); that is set by the consumer binding, not on the queue itself.

## Created by Cloudflare on deploy

Nobody creates these by hand: Cloudflare makes them when the API Worker is deployed from the `staging` environment of `apps/api/wrangler.jsonc` (`pnpm run deploy`, docs/deploy.md). The redeploy of 2026-11-16 (CR-063) created the first three; the phase 2 redeploy of 2026-11-19 (CR-081) created `PersonaBuilder` and `coldmailer-staging-research-workflow` and attached Browser Run.

| Name | Kind | Belongs to | Created |
| --- | --- | --- | --- |
| `MailboxCoordinator` | Durable Object namespace (SQLite, migration `v1`) | `coldmailer-api`, binding `MAILBOX_COORDINATOR` | 2026-11-16 |
| `WorkspaceLive` | Durable Object namespace (SQLite, migration `v2`) | `coldmailer-api`, binding `WORKSPACE_LIVE` | 2026-11-16 |
| `coldmailer-staging-sequence` | Workflow (class `SequenceWorkflow`) | `coldmailer-api`, binding `SEQUENCE_WORKFLOW` | 2026-11-16 |
| `PersonaBuilder` | Durable Object namespace (SQLite, migration `v3`) | `coldmailer-api`, binding `PERSONA_BUILDER` | 2026-11-19 |
| `coldmailer-staging-research-workflow` | Workflow (class `ResearchWorkflow`) | `coldmailer-api`, binding `RESEARCH_WORKFLOW` | 2026-11-19 |
| `BROWSER` | Browser Run binding (no resource of its own; billed to the account, Workers Paid) | `coldmailer-api` | 2026-11-19 |
| `AI` | Workers AI binding (no resource of its own; billed to the account) | `coldmailer-api` | 2026-11-16 |
| Consumers of the eight `coldmailer-staging-*` queues | Queue consumers (worker `coldmailer-api`) | the queues above | first deploy (T-072), kept (re-attached unchanged 2026-11-19) |
| `* * * * *` | Cron Trigger | `coldmailer-api` | first deploy (T-072), kept |

## Recreate for a self-hoster

Run from `apps/api` with Wrangler signed in (`wrangler login`) or with `CLOUDFLARE_API_TOKEN` set in your shell. Replace `coldmailer-staging` with your own prefix if you like, and copy the ids Wrangler prints into `wrangler.jsonc`.

R2 must be enabled once in the dashboard (R2 Object Storage, then accept the terms) before `r2 bucket create` works, and Queues and Workflows need the Workers Paid plan.

```bash
pnpm exec wrangler whoami
```

```bash
pnpm exec wrangler d1 create coldmailer-staging
```

```bash
pnpm exec wrangler r2 bucket create coldmailer-staging
```

```bash
pnpm exec wrangler kv namespace create coldmailer-staging-cache
```

```bash
for q in mail ai send research tracking delivery system dead-letters; do pnpm exec wrangler queues create "coldmailer-staging-$q"; done
```

List what exists with `wrangler d1 list`, `wrangler r2 bucket list`, `wrangler kv namespace list` and `wrangler queues list`.
