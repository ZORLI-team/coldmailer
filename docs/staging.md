# Staging

> **Not created yet (CR-152).** The project's first staging, named `coldmailer-*`, is being retired by the owner. The repository no longer points at it, so no deploy from `main` can reach its database. This page describes a new staging: create the resources in docs/infrastructure.md, then put the D1 and KV ids there and in `apps/api/wrangler.jsonc`, in place of the zeros. Until then the API's deploy stops at its first step.

Staging runs on workers.dev under the account subdomain `zorli` (decision D-019): the app and the API are two Workers on the same subdomain, so they are one site for cookies. It is bound to the resources in docs/infrastructure.md. The API Worker is deployed from the `staging` environment of `apps/api/wrangler.jsonc`, which adds the Workers AI binding `AI` and the Browser Run binding `BROWSER` to the top level's bindings (docs/deploy.md), so the built-in default models run with no key and the persona agent and research read pages with a headless browser. Browser Run needs no variable, secret or dashboard step on the Workers Paid plan; the redeploy of 2026-11-19 (CR-081) attached it with no extra action. No real prospect is ever emailed from staging.

| Worker           | Address                                    | Folder     |
| ---------------- | ------------------------------------------ | ---------- |
| `zorli-app` | <https://zorli-app.zorli.workers.dev> | `apps/app` |
| `zorli-api` | <https://zorli-api.zorli.workers.dev> | `apps/api` |

The App Worker finds the API by its name (`app` swapped for `api` in the first label of its host, decision D-024), so neither Worker needs a variable to find the other. Keep the names as they are, or set the App Worker's `API_BASE_URL` override below.

This file names variables and secrets only. Values are set by a person in the Cloudflare dashboard and never appear in the repository.

## Required

Set once, by a person, before first-run setup can finish.

| Name         | Worker           | Kind   | How to set it                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ---------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MASTER_KEY` | `zorli-api` | Secret | Generate 32 random bytes in base64 on your own machine (`openssl rand -base64 32`), keep a copy somewhere safe, then in the dashboard: **Workers & Pages** > `zorli-api` > **Settings** > **Variables and Secrets** > **Add** > type **Secret**, name `MASTER_KEY`, paste the value, **Deploy**. It wraps the vault's data keys (F-008): without the same key, stored secrets cannot be read, so never replace it once secrets are stored. |

That is the only required value. Until it is set, `GET /health` on the API answers `"vault": { "status": "error", "code": "vault.master_key_missing", ... }` and the setup page shows a notice explaining this step. `/health` still answers 200 then: it stays 200 while the Worker is up and reports a vault problem in its body, never as a 503, so a fresh deployment does not look down before a person can set `MASTER_KEY` (the owner's decision on CR-036).

## Optional overrides

Leave these unset on staging. Each replaces something the Workers work out for themselves (docs/configuration.md says how); set one only when the default does not fit. They are set the same way as `MASTER_KEY` (plain text variables, except `SETUP_TOKEN`, a secret), and `keep_vars` in each `wrangler.jsonc` stops a deploy from erasing them.

| Name                       | Worker           | Kind     | Replaces                                                                                                                                                          |
| -------------------------- | ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SETUP_TOKEN`              | `zorli-api` | Secret   | The one-time setup code the API writes to its logs. Use it only if that code is lost before the first admin signs in (a random string of at least 32 characters). |
| `API_BASE_URL`             | `zorli-api` | Variable | The API's base URL, otherwise the origin each request reached.                                                                                                    |
| `APP_ORIGINS`              | `zorli-api` | Variable | The app origins the API answers, otherwise those saved on the setup page or any https origin on `zorli.workers.dev`.                                              |
| `BUILDBASE_ORG_ID`         | `zorli-api` | Variable | BuildBase's organisation id, served by `/config.json` only until the setup page saves BuildBase's details. Not needed.                                            |
| `BUILDBASE_CLIENT_ID`      | `zorli-api` | Variable | BuildBase's auth client id, as above. Not needed.                                                                                                                 |
| `SEND_RECIPIENT_ALLOWLIST` | `zorli-api` | Variable | Who may be mailed, otherwise anyone. Set it on staging to the test addresses and domains (see below).                                                             |
| `API_BASE_URL`             | `zorli-app` | Variable | The API's address guessed from the app's own (`zorli-api.zorli.workers.dev`).                                                                                |

Build variables for Workers Builds (`NODE_VERSION`, `TURBO_TELEMETRY_DISABLED`, `WRANGLER_SEND_METRICS`) are not runtime variables; they are listed in docs/deploy.md.

## Recipient allowlist

Set `SEND_RECIPIENT_ALLOWLIST` on `zorli-api` (a plain variable, kept across deploys by `keep_vars`) to the test addresses and domains staging may mail, comma-separated, for example `@example.com,qa@yourdomain.example`. While it is set, staging sends to no one else: a message to any other address is blocked as `recipient_not_allowed`, and a sequence run waits instead of ending. docs/configuration.md describes the variable.

## First-run setup on staging

1. Set `MASTER_KEY` (above).
2. Check the API: `curl https://zorli-api.zorli.workers.dev/health` answers `setup.status` (`required` or `complete`), `setup.adminClaimed` and `vault.status`. Open the setup page when `vault.status` is `ok`.
3. Open <https://zorli-app.zorli.workers.dev>. Every page leads to `/setup` until setup is complete.
4. Find the setup code: in the dashboard, **Workers & Pages** > `zorli-api` > **Observability** (Logs), search for "first-run setup code"; or run `wrangler tail zorli-api` from `apps/api` while you reload the setup page. The code was written once, when the setup page (or anyone) first asked `GET /v1/setup/status`.
5. Enter the code, then BuildBase's details (organisation id, auth client id, client secret, organisation API token, API address; the API address is `https://api.console.buildbase.app` for BuildBase's hosted console, and the organisation API token is `<organisation id>:<secret>`, created with the admin role by the organisation's owner), then sign in from the same browser to become the instance admin, then save BuildBase's webhook signing secret. In BuildBase, register the sign-in return address the setup page shows and the webhook URL `https://zorli-api.zorli.workers.dev/v1/webhooks/buildbase`.

`GET /health` then answers `"setup": { "status": "complete", "adminClaimed": true }`.

## Real mailbox round trip

`pnpm e2e:real` (T-073, `scripts/e2e-real/`) is run by a person, from their own machine, against staging with two Google test users: the sender (its mailbox connected on staging) and the prospect. It enrols the prospect in a two-step test sequence, reads step 1 in the prospect's Gmail, replies as the prospect, and checks that the reply lands in the thread labelled interested, that the enrolment stops before step 2, that a draft is ready, and, once the harness approves it, that the reply arrives in the same Gmail thread. It also checks step 1's delivery: inbox or spam, one-click List-Unsubscribe, a DKIM signature over List-Unsubscribe with `dkim=pass`, and that Gmail kept the Message-ID the API set. It prints a report (`--json` for JSON) and exits 0 only when every check passed. Only the prospect test user is ever emailed, and only after its Gmail has answered as `TEST_PROSPECT_EMAIL`.

`pnpm e2e:real --dry-run` runs the same harness against the fakes of `@ce/testing`, with no network; `pnpm verify` runs it (root `test:workers`).

These variables belong to the person's shell for this one command. They are not Worker variables or secrets (D-024 is unaffected): never set them in Cloudflare, and never write their values into the repository.

| Name                                 | Needed | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E_API_URL`                        | yes    | The staging API's address, `https://zorli-api.zorli.workers.dev`.                                                                                                                                                                                                                                                                                                                                                                         |
| `TEST_SENDER_EMAIL`                  | yes    | Google test user 1: the sender mailbox, connected on staging once by a person (Mailboxes, Connect, Google).                                                                                                                                                                                                                                                                                                                                    |
| `TEST_PROSPECT_EMAIL`                | yes    | Google test user 2: the prospect. Never a real person's address.                                                                                                                                                                                                                                                                                                                                                                               |
| `TEST_PROSPECT_GOOGLE_CLIENT_ID`     | yes    | The OAuth client the prospect's refresh token was issued to (a Desktop client in a Google Cloud project of your own, the prospect added as a test user).                                                                                                                                                                                                                                                                                       |
| `TEST_PROSPECT_GOOGLE_CLIENT_SECRET` | yes    | That client's secret.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TEST_PROSPECT_GOOGLE_REFRESH_TOKEN` | yes    | A refresh token of the prospect for that client, with the `gmail.readonly` and `gmail.send` scopes (for example from Google's OAuth 2.0 Playground, using your own client).                                                                                                                                                                                                                                                                    |
| `E2E_SESSION_ID`                     | no     | A signed-in session of the test person: sign in to the staging app as the sender's owner, open `https://zorli-api.zorli.workers.dev/v1/auth/session` in the same browser and copy `sessionId`. Without it the harness prints a BuildBase sign-in address to open, which needs `http://127.0.0.1:<E2E_SIGNIN_PORT>/callback` allowed as a sign-in return address in BuildBase (CR-009: there is no token exchange for a named person yet). |
| `E2E_SIGNIN_PORT`                    | no     | The local port of that sign-in return address; 8976 when unset.                                                                                                                                                                                                                                                                                                                                                                                |
| `E2E_WORKSPACE_ID`                   | no     | The BuildBase workspace to act in, when the test person belongs to more than one.                                                                                                                                                                                                                                                                                                                                                              |
| `E2E_WAIT_MINUTES`                   | no     | The longest wait of each stage; `CATCHUP_SYNC_MINUTES` (15) when unset.                                                                                                                                                                                                                                                                                                                                                                        |

Before the first run, once:

1. Connect the sender's Gmail on staging and turn on test mode for it: as an instance admin, `PUT /v1/settings/test_mode/instance` with the mailbox's id, or run the harness once with `--enable-test-mode`. Test mode only skips the send window for the listed mailboxes.
2. Check that triage and drafting have a model that can run on staging (Settings, Models): the staging API Worker has the Workers AI binding `AI`, so the built-in default runs there with no key; an instance model with a key works too. The harness checks this first.

Then, from the repository root:

```bash
pnpm e2e:real
```

A failed precondition stops the run before anything is sent. The run leaves its sequence (named `Round trip <run id>`) and its thread on staging; the report lists their ids.

## Deploying

Normally Workers Builds deploys both Workers on every push to `main` once a person has connected the repository: docs/deploy.md, "Connecting the repository", lists the exact dashboard steps (including the two permissions to add to the build token). Until then, or by hand, from the repository root with Wrangler signed in:

```bash
pnpm verify
```

```bash
pnpm --filter @ce/api run deploy
```

```bash
pnpm --filter @ce/app build && pnpm --filter @ce/app run deploy
```

Deploy the API first: its deploy applies pending D1 migrations to `zorli-staging` before the new version goes live, then deploys the `staging` environment (`--env staging`, the Worker `zorli-api` with the Workers AI and Browser Run bindings).

## Status

See the evidence of T-072 in docs/plan/TASKS.md for the first deploy and what the HTTPS checks answered, and CR-063 and CR-081 in docs/plan/CHANGE-REQUESTS.md for the redeploys before gates G1 and G2; screenshots of the deployed setup page are in `docs/screenshots/staging/`.
