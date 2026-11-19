# Changelog

User-visible changes, newest first. Self-hosters: read this before each upgrade (docs/self-hosting/upgrades.md); it names any new resource, permission or console step.

## Unreleased

### Added

- Self-hosting (T-066, F-051): `node scripts/setup-cloudflare.mjs` creates every Cloudflare resource an instance needs (D1, R2, KV, Queues, Vectorize, AI Gateway) in your own account, writes `wrangler.self-host.jsonc` for the API and the app, and with `--deploy` deploys both Workers, applying D1 migrations first. Guides in `docs/self-hosting/`: the whole setup, BuildBase, the Google and Microsoft apps, domains, tracking domains and upgrades.
