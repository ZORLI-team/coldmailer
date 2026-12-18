# Configuration

Decision D-024: a deployment needs one secret, `MASTER_KEY`. Everything else is worked out at run time or entered by the first admin on the app's setup page, and kept in the instance settings or the encrypted vault. The variables that existed before still work, but only as optional overrides.

## Required

| Name         | Worker                 | Kind   | What it is                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ---------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MASTER_KEY` | API (`coldmailer-api`) | Secret | Wraps the vault's data keys (AES-256-GCM, F-008). 32 random bytes in base64: `openssl rand -base64 32`. Keep a copy somewhere safe: without it the stored secrets (BuildBase's client secret and API token, the webhook secret, later mailbox tokens) cannot be read. It cannot live in D1, which is why it is the one value set in the dashboard. |

Set it in the Cloudflare dashboard: Workers & Pages, the API's Worker, Settings, Variables and Secrets, Add, type Secret. If it is missing or wrong, the setup page says so before anything else and explains this step.

## Worked out at run time

| Value                           | How                                                                                                                                                                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The API's base URL              | The origin of each request the API answers (`https://coldmailer-api.<you>.workers.dev`, or your own domain).                                                                                                                                       |
| The API's address, for the app  | The App Worker's `/config.json` names the sibling Worker: the app's host with `app` swapped for `api` in its first label (`coldmailer-app.<you>.workers.dev` gives `coldmailer-api.<you>.workers.dev`, `app.example.com` gives `api.example.com`). |
| The app origins the API answers | Until an admin saves exact ones, any https origin on the API's registrable domain (on workers.dev, every Worker of your own account subdomain; on a domain, every subdomain of it). On a local API, any `http://localhost` port.                   |

## Entered on the setup page

Open the app (`https://coldmailer-app.<you>.workers.dev`): before setup every page leads to `/setup`, which shows a checklist of what is done and what is left.

| Step           | Where it is kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup code     | The API makes a one-time code the first time the setup page opens, keeps only its SHA-256 hash, and writes the code once to the Worker's logs. Find it in the dashboard (the API's Worker, Logs, search for "first-run setup code") or with `wrangler tail` on the API's Worker while you reload the setup page. It opens setup until the first admin signs in.                                                                                                                                                                                                                                                                                                                                                   |
| Vault key      | Checks `MASTER_KEY` (above).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| BuildBase      | The organisation id, auth client id and API address go to the instance settings; the client secret and organisation API token go to the vault, after BuildBase accepted them. The check opens a sign-in request with the organisation and client id (a wrong one is named on the page, not a 503), sends the client secret through the sign-in code exchange with a code no sign-in issued (BuildBase checks the secret before the code), and swaps the organisation API token for a session at the token exchange, as background work does. Create the token with the admin role while signed in as the organisation's owner: the exchanged session is its creator's (docs/self-hosting/buildbase.md, step 1.3). |
| App address    | Optional: save the exact origins the app is served from to replace the default above. A list that leaves out the address you are using is refused, so you cannot lock the page out; an empty list goes back to the default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| First admin    | Sign in from the browser that entered the setup code. The API left an HttpOnly cookie there proving it, so you become the instance admin and the code stops working. Someone who signs in first without the code becomes an ordinary user; a person signed in without the code can still enter it on the setup page to become the admin while nobody is.                                                                                                                                                                                                                                                                                                                                                          |
| Webhook secret | BuildBase's webhook signing secret, in the vault.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Who can claim a fresh public deployment? Only someone with the setup code: it carries 100 random bits, exists only in the Worker's logs (readable by your Cloudflare account), is never answered by any route, and is never replaced by a request, so a visitor cannot swap it for one of their own. Signing in first is not enough to become the admin.

## Optional overrides

Set these only when the defaults do not fit. Each is a plain variable (or, for `SETUP_TOKEN`, a secret) on the Worker named.

| Name                                      | Worker                 | Overrides                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SETUP_TOKEN`                             | API                    | The setup code. When set, no code is issued and only this value opens setup (a random string of at least 32 characters, for example `openssl rand -base64 32`). Use it if the logged code is lost.                                                                                                                       |
| `API_BASE_URL`                            | API                    | The API's base URL derived from the request.                                                                                                                                                                                                                                                                             |
| `APP_ORIGINS`                             | API                    | The app origins, comma-separated, each an https origin on the API's registrable domain. Takes precedence over origins saved on the setup page.                                                                                                                                                                           |
| `BUILDBASE_ORG_ID`, `BUILDBASE_CLIENT_ID` | API                    | BuildBase's public ids, served by `/config.json` only until the setup page saves BuildBase's details. Not needed any more.                                                                                                                                                                                               |
| `API_BASE_URL`                            | App (`coldmailer-app`) | The API's address guessed from the app's own. Needed when the two Workers are not named alike (`…app…` and `…api…`) or live on different hosts.                                                                                                                                                                          |
| `SEND_RECIPIENT_ALLOWLIST`                | API                    | Who may be mailed: by default anyone. A comma-separated list of addresses (`qa@example.com`) and domains (`@example.com`, its subdomains too); while set, a message to anyone else is blocked as `recipient_not_allowed` and sequence runs wait. Set it on any server that must never mail real people, such as staging. |

A set but invalid override is named (never its value) in the 503 answer of `/config.json` and on the app's start-up screen. The T-004 spike variables (`BUILDBASE_SERVER_URL`, `BUILDBASE_CLIENT_SECRET`, `BUILDBASE_API_TOKEN`, `AGENT_TOKEN_SECRET`) belong to test code only; the deployed Worker never reads them.

## Outside providers each workspace adds itself

No variable configures these (D-013, D-024). A workspace admin turns each provider on in the app and adds the workspace's own key; the key goes to the workspace's vault and is shown back only by its last four characters. Saving or forgetting a key needs `settings.update` and a recent sign-in. A provider runs only while it is turned on and its key is saved.

| Settings screen           | Settings section  | What the section holds                                                                                                                                                                                                                                                                  | Keys (vault)                                                                 |
| ------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Settings, Discovery       | `discovery`       | `enabled`: the discovery providers turned on (`exa`); none by default. The import screen's "Find companies" searches only these.                                                                                                                                                        | Exa's API key (`PUT` or `DELETE /v1/discovery/exa/key`)                      |
| Settings, Contact finding | `contact_finding` | `acceptRisky` (risky addresses may be enrolled; off: valid ones only), `allowFreeMail` (addresses at free mail services may be enrolled; off by default), `finders` (`hunter`) and `verifiers` (`zerobounce`), both empty by default.                                                   | Hunter's and ZeroBounce's API keys (`/v1/contacts/providers/{provider}/key`) |
| Settings, CRM             | `crm`             | `enabled`: the CRMs turned on (`hubspot`); none by default. Interested replies are synced to these, and "Import do-not-contact list" reads their opportunity and customer domains. `hubspot`: the `pipeline` and `dealStage` new deals start in (`default` and `appointmentscheduled`). | HubSpot's private app token (`PUT` or `DELETE /v1/crm/hubspot/key`)          |

## Tracking domains (optional)

Workspaces can use a subdomain of their own website (such as `track.brightside.com`) for tracking and unsubscribe links (F-045). Each is a Cloudflare for SaaS custom hostname on one zone of the instance, and no variable configures it (D-024). To offer it:

1. In Cloudflare, on a zone you own (for example the product's own domain), turn on Cloudflare for SaaS (SSL/TLS, Custom Hostnames), set a fallback origin (such as `track.<your domain>`, a proxied record on that zone), and route the zone's traffic for custom hostnames to the API Worker (a Worker route `*/*` for `coldmailer-api` on that zone). That route also catches the zone's own hostnames, such as its website: give each of those a route `<hostname>/*` with Worker **None**, or use a zone kept for tracking only ([self-hosting/tracking-domains.md](self-hosting/tracking-domains.md)).
2. Create an API token with Zone, SSL and Certificates, Edit on that zone.
3. Signed in as the instance admin, open Settings, Tracking domains, and enter the zone id and the token under "Cloudflare for SaaS (this instance)". Both are tested first. The token goes to the instance vault as `tracking_domains.cloudflare_token` and is shown back only by its last four characters; the zone id, the zone's name and the CNAME target (the fallback origin, unless named) go to the instance settings section `tracking_domains`, whose `apiUrl` is Cloudflare's API (only `http://localhost` or `http://127.0.0.1` may replace it, for local checks).

Once connected, the API Worker serves the API on the zone and its subdomains, on `API_BASE_URL`'s host and on workers.dev, serves tracking domains on their own hostnames (`/robots.txt` disallows crawling, `/` redirects to the company's website), and refuses any other host. Before it is connected, every host reaches the API as before.

Link and open tracking (F-046) is off by default and uses a workspace's active tracking domain only. A workspace admin turns it on in the workspace settings section `tracking` (`enabled`, then `opens` and `clicks` as the default for campaigns, links never tracked, and `retentionDays`, at most TRACKING_RETENTION_DAYS); campaigns and sequence steps can set their own with `PUT /v1/tracking/controls/...`. Tokens are signed with a key derived from `MASTER_KEY`; no other variable is needed. The open image is only added to emails with an HTML part, never for recipients who look to be in TRACKING_BLOCKED_COUNTRIES (by time zone or country domain).

## Hosted mode (optional)

An instance bills nothing by default (self-host, F-050). To run it as a hosted service, an instance admin sets the instance settings section `billing` to `{ "mode": "hosted" }` with `PUT /v1/settings/billing/instance`; no variable or code change is needed, and setting it back to `self_host` turns billing off again. In hosted mode, using the BuildBase organisation entered on the setup page:

- research steps, reply drafts and rewrites, and persona agent turns hold BuildBase credits first and settle at the Workers AI tokens and Browser Run time they used (BILLING_* constants); a workspace without enough credits is told so (`billing.insufficient_credits`), and its drafts wait as Needs your input;
- each workspace's plan turns the features `mcp_writes` (the MCP write tools) and `tracking` on or off, and its limits `mailboxes` and `tracking_domains` count connected mailboxes and tracking domains (`billing.limit_reached` at the limit). Set these feature and limit slugs on the plans in the BuildBase console. (An `autopilot` feature slug is reserved, but autopilot is not built and the slug gates nothing yet.)

The suppression list stays instance-wide in both modes.

## Local development

```bash
pnpm install
```

```bash
pnpm dev
```

`pnpm dev` applies the D1 migrations to a local database, then starts the API under `wrangler dev` with its `dev` environment (local resources only, and a fake `MASTER_KEY` that is public and must never protect anything real), the app on <http://localhost:5173> and the fake BuildBase. The fakes print the BuildBase details to paste on the setup page; the API prints the setup code (look for "first-run setup code"). Open <http://localhost:5173>, enter the code and the details, sign in (the fake's hosted page signs in a demo person at once), and paste the fake webhook secret the fakes printed.

## Screenshots

```bash
pnpm screenshots
```

Starts the same local stack as the browser checks, walks setup and saves every app screen, light and dark at 375 and 1280 px, to `docs/screenshots/<screen>/` (PNG at device scale 1).
