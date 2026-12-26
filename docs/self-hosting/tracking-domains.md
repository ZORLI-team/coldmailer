# Tracking domains (optional)

Unsubscribe links, and open and click tracking when a workspace turns it on, point at the instance's API address by default. A tracking domain lets each workspace use a subdomain of its own website instead, such as `track.brightside.com`, which looks better to readers and to spam filters (F-045). Skip this page if you do not need it: unsubscribe links work without it.

Each tracking domain is a **Cloudflare for SaaS custom hostname** on one zone of yours. You set that zone up once for the whole instance; after that, workspace admins add their own tracking domains in the app.

## 1. Set up Cloudflare for SaaS (once, in the dashboard)

Use a zone you own on Cloudflare, for example the instance's own domain `example.com` ([domains.md](domains.md)).

1. Add a proxied DNS record to serve as the **fallback origin**, for example `track.example.com` (an `AAAA` record to `100::` is enough, since the Worker answers it).
2. **SSL/TLS** > **Custom Hostnames**: turn on Cloudflare for SaaS and set the fallback origin to `track.example.com`.
3. **Workers Routes**: add the route `*/*` for the zone, Worker `<prefix>-api`, so requests for every custom hostname reach the API.
4. The `*/*` route also catches the zone's own hostnames, such as your website at `example.com` and `www.example.com`. For each hostname of the zone that the API must not answer, add a route `<hostname>/*` with Worker set to **None**; a more specific route wins over `*/*` ([Cloudflare: Workers as your fallback origin](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/)). The app's and the API's own Worker routes or custom domains are more specific already. Simplest of all is a zone used only for tracking, which has no website to catch.

## 2. Make a token for Zorli

**My Profile** > **API Tokens** > **Create Token** > custom token with **Zone** > **SSL and Certificates** > **Edit**, limited to that zone. Zorli uses it to add and check each workspace's custom hostname.

## 3. Connect it in the app

Signed in as the instance admin: **Settings** > **Tracking domains** > "Cloudflare for SaaS (this instance)". Enter the zone id (on the zone's **Overview**) and the token. Both are tested before they are saved; the token goes to the instance's encrypted vault and is shown again only by its last four characters.

The zone must be the one your API is served from, or `API_BASE_URL` must name the API's own address: once a zone is connected the API answers only on that address, on hostnames of the zone, on `workers.dev` and on the tracking domains. A zone that would shut out the address you are using is refused.

## 4. What workspaces do

A workspace admin opens **Settings** > **Tracking domains**, adds a subdomain of their website and creates the CNAME record the page shows (pointing at the fallback origin) at their own DNS host. The domain becomes active once Cloudflare has validated it and issued its certificate; the page shows where it stands.

Once connected, the API serves tracking domains on their own hostnames: `/robots.txt` asks crawlers to stay away and `/` sends visitors to the company's website. Any other host is refused. A removed domain, and the domain of an archived workspace, keeps serving unsubscribe links for TRACKING_DOMAIN_REMOVED_KEEP_DAYS.

Open and click tracking stays off until a workspace admin turns it on (workspace setting `tracking`), and opens are never tracked for recipients who appear to be in a country listed in TRACKING_BLOCKED_COUNTRIES (docs/plan/CONSTANTS.md). docs/configuration.md ("Tracking domains") has the details.
