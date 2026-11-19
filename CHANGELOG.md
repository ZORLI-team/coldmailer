# Changelog

User-visible changes, newest first. Self-hosters: read this before each upgrade (docs/self-hosting/upgrades.md); it names any new resource, permission or console step.

## Unreleased

### Added

- Domains cutover (T-075, F-051): `node scripts/switch-domains.mjs --app-host app.example.com --api-host api.example.com` attaches your own domain to the app and API Workers as Cloudflare custom domains, then checks that the app, the API and sign-in's cross-origin rules answer on the new hosts, with no rebuild. `--dry-run` only reads; `--check` only checks. It lists any Worker variable that still names a workers.dev address and the BuildBase, Google and Microsoft console changes to make (docs/DOMAINS.md). New token permissions for this step: Workers Scripts Edit, and Zone Read, DNS Edit and Workers Routes Edit on the zone.
- Backups and restore (T-067, F-053): docs/operations/restore.md explains what is backed up and how to restore the D1 database to any minute of the last 30 days with Time Travel, including saving and re-applying the suppressions and person deletions made since the restore point, and rebuilding the inbox search index. `node scripts/restore-drill.mjs` checks the database, runs a timed restore drill on a database you name, and does the save, re-apply and rebuild steps. The setup script now says that R2 has no object versioning to turn on.
- Self-hosting (T-066, F-051): `node scripts/setup-cloudflare.mjs` creates every Cloudflare resource an instance needs (D1, R2, KV, Queues, Vectorize, AI Gateway) in your own account, writes `wrangler.self-host.jsonc` for the API and the app, and with `--deploy` deploys both Workers, applying D1 migrations first. Guides in `docs/self-hosting/`: the whole setup, BuildBase, the Google and Microsoft apps, domains, tracking domains and upgrades.
