# Changelog

User-visible changes, newest first. Self-hosters: read this before each upgrade (docs/self-hosting/upgrades.md); it names any new resource, permission or console step.

## Unreleased

### Added

- Research the rest (CR-121): after calibration, "Research the rest" on the persona screen (and in the new campaign wizard's companies step) researches every company that still waits for the persona's current version, up to 100 a request and 3 runs at a time, then shows the progress, how it ended and the companies it skipped and why (do-not-contact list, a run going, researched already), with a link to Review. In hosted mode each company costs research credits; when they run out the request stops and says so. API: `GET`/`POST /v1/personas/{id}/research` and `POST /v1/personas/{id}/research/stop`; agents get `research_companies` and `get_persona_research`. Applies migration 0033 (`research_batches`).
- Open-source files (CR-115): the README now explains what the product does and refuses to do, how to self-host and develop it, and how the code is laid out. New: `LICENSE` (GNU AGPL-3.0, for the apps and the rest of the repository), `packages/client/LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), `SECURITY.md` (private reporting through GitHub security advisories), `SUPPORT.md` and `GOVERNANCE.md`; issue forms, a pull request template, `CODEOWNERS` and Dependabot settings in `.github/`; and a GitHub Actions workflow that runs `pnpm verify` and the browser tests on every pull request and every push to `main`. Nothing changes for a running instance.
- Project site (T-068, F-054): `apps/site` builds a static site with a landing page, the docs and this changelog, in the app's fonts and colours, light and dark, loading nothing from other hosts. The docs pages are built from the repository's own `docs/` files (self-hosting guides, configuration, domains, backups and restore, permissions), so they change with the code; draft legal pages are not published. Build it with `pnpm --filter @ce/site build` (output in `apps/site/dist/`); `pnpm verify` now also checks every link on the site.
- Domains cutover (T-075, F-051): `node scripts/switch-domains.mjs --app-host app.example.com --api-host api.example.com` attaches your own domain to the app and API Workers as Cloudflare custom domains, then checks that the app, the API and sign-in's cross-origin rules answer on the new hosts, with no rebuild. `--dry-run` only reads; `--check` only checks. It lists any Worker variable that still names a workers.dev address and the BuildBase, Google and Microsoft console changes to make (docs/DOMAINS.md). New token permissions for this step: Workers Scripts Edit, and Zone Read, DNS Edit and Workers Routes Edit on the zone.
- Backups and restore (T-067, F-053): docs/operations/restore.md explains what is backed up and how to restore the D1 database to any minute of the last 30 days with Time Travel, including saving and re-applying the suppressions and person deletions made since the restore point, and rebuilding the inbox search index. `node scripts/restore-drill.mjs` checks the database, runs a timed restore drill on a database you name, and does the save, re-apply and rebuild steps. The setup script now says that R2 has no object versioning to turn on.
- Self-hosting (T-066, F-051): `node scripts/setup-cloudflare.mjs` creates every Cloudflare resource an instance needs (D1, R2, KV, Queues, Vectorize, AI Gateway) in your own account, writes `wrangler.self-host.jsonc` for the API and the app, and with `--deploy` deploys both Workers, applying D1 migrations first. Guides in `docs/self-hosting/`: the whole setup, BuildBase, the Google and Microsoft apps, domains, tracking domains and upgrades.

### Changed

- Whole-app review (CR-123; every finding and its status in docs/reviews/2026-11-22-audit.md):
  - Pause all sending is now a server-side switch for the whole workspace, inside a campaign or not, with Resume sending; replies you approve still go.
  - Enrolling a contact by hand outside a campaign needs the workspace's compliance footer (postal address and opt-out line), set beside a sequence's sending rules.
  - A mailbox or domain that cannot send holds an enrolment and retries, instead of stopping it; it carries on as soon as the mailbox or domain is back.
  - Approving into a campaign may send from a teammate's private mailbox that they put in the campaign's pool; the pool pickers say so.
  - Home says the workspace is ready only when it can send (the main domain no longer counts), lists signed-out mailboxes and failing domains under Needs you, and shows a member only their own step. Invite your team opens Members.
  - A member whose role holds none of the app's permission keys sees one notice that explains how an admin sets them up in BuildBase.
  - When a session ends, the app signs you in again and brings you back to the page.
  - Opening a thread reads less of each stored message, a few at a time; the app no longer refetches every screen when you return to the tab.

- Branding comes from one place (CR-120): the product's name, wordmark, tagline, description, links, machine name and logo are `packages/brand/src/config.ts` and `packages/brand/assets/icon.svg`, read by the app, the site and the API, and every colour and size comes from the design tokens. A self-hoster rebrands by editing those and redeploying; docs/self-hosting/branding.md explains how, and what must never change (key-derivation strings, webhook headers, Cloudflare resource names). Visible changes with today's brand: the agent prompts say "In Footnote, …" (the name the Connect an agent screen tells people to give the connector) instead of "In coldmailer, …"; the instance alert's title and Slack's link read "Footnote needs a look" and "Open in Footnote"; links to other sites tell screen readers they open in a new tab; the setup wizard's What next cards, step list and progress bar, and the wizards' card links, use the shared @ce/ui components, so they look the same in every wizard. Nothing to do on upgrade.
- Results names each drafting model for people, such as "Workers AI, large (first emails)", instead of its raw id; `GET /v1/results` gives each model group a `label` (CR-119).
- A burst of requests with the same session (such as Test all on Deployment) no longer fails with a server error when Cloudflare KV refuses to rewrite the cached session check (CR-119).

- Security and performance pass (T-069): workspace export zips are now deleted from R2 7 days after they are written (EXPORT_RETENTION_DAYS, by a new hourly step of the existing Cron Trigger; the export row stays, and a download after that answers `data_rights.export_not_ready`, so ask for a new export). The app's pages now forbid being framed by other sites and send `X-Content-Type-Options: nosniff`. Reading large IMAP answers is now linear in their size. The Developers screen says "1 attempt" for a single delivery attempt. docs/deploy.md now states that `MASTER_KEY` must never change once set: it wraps the stored secrets and signs every unsubscribe and tracking link already sent.

### Security

- CR-123: API keys a member made are revoked when they leave or change role; changing a webhook's address needs a recent sign-in; a mailbox sign-in that returns in another person's browser connects nothing; SETUP_TOKEN must be at least 32 characters and its recovery may not change BuildBase's address or organisation; outgoing requests time out after OUTBOUND_HTTP_TIMEOUT_SECONDS; Gmail pushes are accepted only from a service account of the topic's own project (self-hosters: create the push subscription with such an account, as docs/self-hosting/google.md says); an archived workspace's mailboxes are retired (tokens revoked, secrets wiped).

### Fixed

- CR-123: one address can no longer get two running enrolments from a double click or two reviewers at once (migration 0034 also stops any duplicates already there).
