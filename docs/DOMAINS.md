# Moving from workers.dev to official domains

Staging starts on workers.dev (decision D-019). Do not email real prospects until this is done: workers.dev links are distrusted by spam filters.

Nothing is rebuilt. The app reads its API's address from its own `/config.json`, which swaps `app` for `api` in the app's host (or adds `api.` to a bare domain), and the API works out its base URL from each request and, by default, lets any https app origin on its own registrable domain call it (docs/configuration.md). So the move is: attach the domains, point the outside consoles at the new hosts, check, then retire the old addresses. The self-hosting guide's version of the same steps is [docs/self-hosting/domains.md](self-hosting/domains.md).

## Before you start

- The domain's DNS is on Cloudflare, in the same account as the Workers.
- Pick two hosts in that one zone, named alike: `app.example.com` for the App Worker and `api.example.com` for the API Worker (with a prefix, `<prefix>-app` and `<prefix>-api`), or the bare `example.com` for the app and `api.example.com` for the API. The script refuses hosts that are not named this way, because the app would not find its API.
- Neither host has a DNS record yet: Cloudflare cannot add a custom domain over one.
- If tracking domains (Cloudflare for SaaS) are connected on another zone, the API refuses hosts outside that zone, its subdomains and workers.dev; use that zone or connect the tracking setup to the new one.
- A Cloudflare API token in your shell as `CLOUDFLARE_API_TOKEN`, with **Account** > **Workers Scripts** > **Edit**, and on the zone **Zone** > **Zone** > **Read**, **Zone** > **DNS** > **Edit** and **Zone** > **Workers Routes** > **Edit** (attaching a custom domain creates its DNS record). Set `CLOUDFLARE_ACCOUNT_ID` (or pass `--account-id`) when the token sees more than one account. The script never prints or stores it.

## Both addresses work while you move

An instance that is already sending does not have to stop. Without an `API_BASE_URL` override the API answers on workers.dev and on the new domain at once, each as its own address, so move in two parts: first add the new address beside the old one, then move the agents.

Set one variable on the API Worker first (**Settings** > **Variables and Secrets**, plain text): `APP_ORIGINS`, naming the new app address and the old one, for example `https://app.example.com,https://<prefix>-app.<you>.workers.dev`. First-run setup saved the address the first admin signed in from as the only one allowed, so without this the API refuses the new app. The version of the API that is running must include CR-188: an older one refuses a list that names two domains, on both addresses.

| What is running                    | While both addresses work                                                        | When it changes                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Agents connected over MCP          | Keep working on the old `/mcp` address                                           | Setting `API_BASE_URL` on the API, or turning its workers.dev address off, ends their access: connect them again on the new address first |
| People signed in                   | Stay signed in on the old app; sign in once on the new one                       |                                                                                                                                           |
| Connected mailboxes                | Keep sending and syncing; their sign-ins do not depend on the address            | Connecting or reconnecting Google from the new app needs the new redirect URI                                                             |
| BuildBase's webhook and token URLs | Work on either address                                                           | Change them to the new host at any time; keep the profile URL (`/v1/mcp/me`), if set, on the address the agents use                       |
| Unsubscribe links in sent email    | Work as long as the API's workers.dev address is on and `MASTER_KEY` is the same | Never turn that address off                                                                                                               |
| Sequences already running          | Go on, with unsubscribe links on the address they were started from              | Setting `API_BASE_URL` gives their next emails the new address                                                                            |

## Run the script

Read the plan first; it changes nothing:

```bash
node scripts/switch-domains.mjs --app-host app.example.com --api-host api.example.com --dry-run
```

It finds the zone, both Workers and any custom domains already attached, says `would attach` for each host, and lists any Worker variable that would still pin the old addresses (below). Then run it for real:

```bash
node scripts/switch-domains.mjs --app-host app.example.com --api-host api.example.com
```

The script:

1. Attaches `app.example.com` to the App Worker and `api.example.com` to the API Worker as custom domains. Cloudflare creates the DNS records and certificates. A host already attached to the right Worker is left alone, so running it again is safe; a host attached to another Worker, or with a DNS record, stops the run before anything is attached.
2. Reads the Workers' variables (Cloudflare's API, read only). The optional overrides `API_BASE_URL` (either Worker) and `APP_ORIGINS` (API Worker) take precedence over what is worked out from the host, so any that still names a workers.dev address is listed for you to change or delete in the dashboard (Worker > **Settings** > **Variables and Secrets**). With no overrides, which is the default, there is nothing to change.
3. Checks the new hosts:
   - `https://api.example.com/health` answers;
   - the API's `/config.json` names `https://api.example.com` as its base URL;
   - the app's `/config.json` names `https://api.example.com` as its API;
   - the API lets `https://app.example.com` call it with credentials (a CORS preflight). If an admin saved exact app origins on the setup page, or first-run setup saved the first admin's, they leave the new origin out and this fails: set `APP_ORIGINS` as above, or, on the old app, **Settings** > **Setup** > **App address**, empty the list (back to the default), then check again.
4. Prints the console steps below with your hosts filled in, and exits with 1 while any check fails or any variable still needs changing.

A new certificate can take a few minutes. If a check fails with no answer, wait and run only the checks (no token needed):

```bash
node scripts/switch-domains.mjs --app-host app.example.com --api-host api.example.com --check
```

`pnpm switch-domains -- <flags>` runs the same script.

## You do

The script cannot change these; it prints them with your hosts. Add the new addresses before you switch people over and keep the old ones until the checks and one sign-in pass.

1. **BuildBase console:** add the sign-in return address `https://app.example.com/sign-in` to the auth client (the setup page shows it once you open the app on its new host), and change the webhook URL to `https://api.example.com/v1/webhooks/buildbase`. If agents connect over MCP, change the agent client's application token URL to `https://api.example.com/v1/mcp/token` (and its profile and revoke URLs, if set, to `/v1/mcp/me` and `/v1/mcp/revoke` on the same host; [buildbase.md](self-hosting/buildbase.md)).
2. **Google Cloud:** add the redirect URI `https://api.example.com/v1/mailboxes/oauth/callback` to each OAuth client, and change any Gmail push subscription's URL to the push endpoint the provider app shows on the new host ([google.md](self-hosting/google.md)).
3. Open `https://app.example.com`, sign in, and connect (or reconnect) one mailbox to check the OAuth round trip. The script cannot sign in for you.

## Afterwards

- Connect each agent again with the new address, `https://api.example.com/mcp` ([connect-an-agent.md](self-hosting/connect-an-agent.md)), and check that it works.
- Then, in one save, set the API Worker's `API_BASE_URL` to `https://api.example.com` and `APP_ORIGINS` to the new app address alone. Sequences that are already running then put the new address in their unsubscribe links too, and the old app stops working. With `API_BASE_URL` set, `APP_ORIGINS` may not name an app on another domain.
- Remove the old workers.dev redirect URIs and webhook URL from Google and BuildBase.
- Set up tracking domains on the new zone ([tracking-domains.md](self-hosting/tracking-domains.md)).
- A removed tracking domain that was ever active keeps its custom hostname on the Cloudflare for SaaS zone for `TRACKING_DOMAIN_REMOVED_KEEP_DAYS` (90 days), so unsubscribe links already sent through it keep working; the tracking domains job deletes it after that (T-085). Do not delete these custom hostnames in the dashboard, and ask their owners to leave the CNAME in place until then. If you connect the tracking setup to a new zone, the job can no longer delete the ones left on the old zone: delete them there yourself once those days have passed.
- Keep the API Worker's workers.dev address on: email already sent carries unsubscribe links on it, and they must keep working. The App Worker's can be turned off (**Settings** > **Domains & Routes**) once nobody uses it.

Mailboxes that are already connected keep working: their sign-ins do not depend on the redirect URI after they are made.
