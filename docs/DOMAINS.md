# Moving from workers.dev to official domains

Staging starts on workers.dev (decision D-019). Do not email real prospects until this is done: workers.dev links are distrusted by spam filters.

## You do

1. Add the domain to Cloudflare and pick hosts on one registrable domain, for example `app.yourproduct.com` and `api.yourproduct.com`.
2. BuildBase console: replace the workers.dev redirect URLs and webhook URL with the new hosts.
3. Google Cloud: add the new OAuth redirect URI; keep the old one until the switch is verified, then remove it.
4. Microsoft Entra (from P3): the same for its redirect URI.
5. Run `node scripts/switch-domains.mjs --dry-run` with your Cloudflare token in the shell, read the plan, then run it without `--dry-run` (the script arrives with task T-075).

## The script does

- Attaches the custom domains to the app and API Workers.
- Updates the API base URL and allowed app origins in the console settings through the API (no rebuild: the app reads `/config.json`).
- Checks sign-in, `/health` and one mailbox OAuth round trip on the new hosts.

## Afterwards

- Set up tracking domains (P3) on the new zone.
- Remove the workers.dev routes once nothing points at them.
