# Staging

Staging runs on workers.dev under the account subdomain `zorli` (decision D-019): the app and the API are two Workers on the same subdomain, so they are one site for cookies. It is bound to the resources in docs/infrastructure.md. No real prospect is ever emailed from staging.

| Worker | Address | Folder |
| --- | --- | --- |
| `coldmailer-app` | <https://coldmailer-app.zorli.workers.dev> | `apps/app` |
| `coldmailer-api` | <https://coldmailer-api.zorli.workers.dev> | `apps/api` |

The App Worker finds the API by its name (`app` swapped for `api` in the first label of its host, decision D-024), so neither Worker needs a variable to find the other. Keep the names as they are, or set the App Worker's `API_BASE_URL` override below.

This file names variables and secrets only. Values are set by a person in the Cloudflare dashboard and never appear in the repository.

## Required

Set once, by a person, before first-run setup can finish.

| Name | Worker | Kind | How to set it |
| --- | --- | --- | --- |
| `MASTER_KEY` | `coldmailer-api` | Secret | Generate 32 random bytes in base64 on your own machine (`openssl rand -base64 32`), keep a copy somewhere safe, then in the dashboard: **Workers & Pages** > `coldmailer-api` > **Settings** > **Variables and Secrets** > **Add** > type **Secret**, name `MASTER_KEY`, paste the value, **Deploy**. It wraps the vault's data keys (F-008): without the same key, stored secrets cannot be read, so never replace it once secrets are stored. |

That is the only required value. Until it is set, `GET /health` on the API answers `"vault": { "status": "error", "code": "vault.master_key_missing", ... }` and the setup page shows a notice explaining this step. `/health` still answers 200 then: it stays 200 while the Worker is up and reports a vault problem in its body, never as a 503, so a fresh deployment does not look down before a person can set `MASTER_KEY` (the owner's decision on CR-036).

## Optional overrides

Leave these unset on staging. Each replaces something the Workers work out for themselves (docs/configuration.md says how); set one only when the default does not fit. They are set the same way as `MASTER_KEY` (plain text variables, except `SETUP_TOKEN`, a secret), and `keep_vars` in each `wrangler.jsonc` stops a deploy from erasing them.

| Name | Worker | Kind | Replaces |
| --- | --- | --- | --- |
| `SETUP_TOKEN` | `coldmailer-api` | Secret | The one-time setup code the API writes to its logs. Use it only if that code is lost before the first admin signs in (any long random string). |
| `API_BASE_URL` | `coldmailer-api` | Variable | The API's base URL, otherwise the origin each request reached. |
| `APP_ORIGINS` | `coldmailer-api` | Variable | The app origins the API answers, otherwise those saved on the setup page or any https origin on `zorli.workers.dev`. |
| `BUILDBASE_ORG_ID` | `coldmailer-api` | Variable | BuildBase's organisation id, served by `/config.json` only until the setup page saves BuildBase's details. Not needed. |
| `BUILDBASE_CLIENT_ID` | `coldmailer-api` | Variable | BuildBase's auth client id, as above. Not needed. |
| `API_BASE_URL` | `coldmailer-app` | Variable | The API's address guessed from the app's own (`coldmailer-api.zorli.workers.dev`). |

Build variables for Workers Builds (`NODE_VERSION`, `TURBO_TELEMETRY_DISABLED`, `WRANGLER_SEND_METRICS`) are not runtime variables; they are listed in docs/deploy.md.

## First-run setup on staging

1. Set `MASTER_KEY` (above).
2. Check the API: `curl https://coldmailer-api.zorli.workers.dev/health` answers `setup.status` (`required` or `complete`), `setup.adminClaimed` and `vault.status`. Open the setup page when `vault.status` is `ok`.
3. Open <https://coldmailer-app.zorli.workers.dev>. Every page leads to `/setup` until setup is complete.
4. Find the setup code: in the dashboard, **Workers & Pages** > `coldmailer-api` > **Observability** (Logs), search for "first-run setup code"; or run `wrangler tail coldmailer-api` from `apps/api` while you reload the setup page. The code was written once, when the setup page (or anyone) first asked `GET /v1/setup/status`.
5. Enter the code, then BuildBase's details (organisation id, auth client id, client secret, organisation API token, API address), then sign in from the same browser to become the instance admin, then save BuildBase's webhook signing secret. In BuildBase, register the sign-in return address the setup page shows and the webhook URL `https://coldmailer-api.zorli.workers.dev/v1/webhooks/buildbase`.

`GET /health` then answers `"setup": { "status": "complete", "adminClaimed": true }`.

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

Deploy the API first: its deploy applies pending D1 migrations to `coldmailer-staging` before the new version goes live.

## Status

See the evidence of T-072 in docs/plan/TASKS.md for the first deploy and what the HTTPS checks answered; screenshots of the deployed setup page are in `docs/screenshots/staging/`.
