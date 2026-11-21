# coldmailer

[![CI](https://github.com/ZORLI-team/coldmailer/actions/workflows/ci.yml/badge.svg)](https://github.com/ZORLI-team/coldmailer/actions/workflows/ci.yml)

Open-source cold email that cites its sources. It researches the companies you want to reach, writes outreach where every claim about a prospect points to a quote from their own site, sends from your own mailboxes, and drafts every reply for a person to approve. It runs entirely on Cloudflare, and you can host it yourself.

> **The name is provisional.** The repository and packages are called coldmailer (`@ce/*`), and the design calls the product "Footnote". Decision D-014 in `docs/plan/DECISIONS.md` will settle it; these docs work with either.

## What it does

- **Research with cited evidence.** Describe who you sell to, import companies or domains, and it reads their sites. Every claim in a draft links to the stored snippet behind it; no source, no claim.
- **Your own mailboxes.** Connect Gmail and Google Workspace, Microsoft 365 and Outlook, or any SMTP and IMAP host. Mail goes out from your mailboxes at a human pace, with automatic pauses on bounces.
- **A person approves what goes out.** Researched first emails wait in a review queue, and every reply is drafted for you to approve or edit. Autopilot exists, per reply intent, only if you turn it on.
- **One inbox for replies.** Replies are sorted by intent, and a reply stops the sequence for everyone at that company before the next step can send.
- **AI agents that never send.** Claude, ChatGPT, Cursor or any MCP client can read the inbox, write reply drafts and set up campaigns. Sending, launching a campaign and approving a draft stay a person's click.
- **Self-host on Cloudflare.** Two Workers in your own account. The only secret you set by hand is `MASTER_KEY`; everything else is entered on the app's setup page.

## What it refuses to do

- Send a claim about a prospect without a saved source behind it.
- Send a reply nobody approved, unless you turned on autopilot for that kind of reply.
- Store your personal mail: only outreach threads are kept.
- Track opens and clicks before you turn tracking on.
- Use outside infrastructure: no analytics, error trackers, outside CDNs or font services. Outside services are limited to BuildBase (sign-in, workspaces, billing), your mail providers, and optional adapters that stay off until you add your own key.
- Automate LinkedIn, run a warm-up network, or sell contact data (non-goals in `docs/PRD.md`).

## Screenshots

| Inbox                                                                              | Review queue                                                                                                      |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| ![The inbox with replies sorted by intent](docs/screenshots/inbox/thread-1280-light.png)  | ![A researched first email waiting for review, with its sources](docs/screenshots/review/prospect-1280-light.png) |
| **Campaign**                                                                       | **First-run setup**                                                                                               |
| ![A campaign and its progress](docs/screenshots/campaigns/campaign-1280-light.png) | ![The setup page checklist](docs/screenshots/setup/buildbase-1280-light.png)                                      |

Every screen, light and dark at 375 and 1280 px, is in `docs/screenshots/` (`pnpm screenshots` regenerates them).

## Self-host it

You need a Cloudflare account on the Workers Paid plan with R2 turned on, a BuildBase organisation, Node.js 22 and Git. The full guide, about an hour, is [docs/self-hosting/README.md](docs/self-hosting/README.md). In short:

1. Fork or clone the repository, then install:

   ```bash
   corepack enable && pnpm install
   ```

2. Make a Cloudflare API token with the permissions the guide lists, and put it in your shell as `CLOUDFLARE_API_TOKEN`.
3. Create every resource (D1, R2, KV, Queues, Vectorize, AI Gateway) and deploy both Workers, applying database migrations first. `--dry-run` shows what it would do.

   ```bash
   node scripts/setup-cloudflare.mjs --deploy
   ```

4. Set `MASTER_KEY` on the API Worker (32 random bytes, `openssl rand -base64 32`). Keep a copy; it must never change ([docs/configuration.md](docs/configuration.md)).
5. Open the app. Every page leads to `/setup`: enter the one-time setup code from the API's logs, connect BuildBase, and sign in as the first admin.

Then, as you need them: [BuildBase](docs/self-hosting/buildbase.md), [Google](docs/self-hosting/google.md) and [Microsoft](docs/self-hosting/microsoft.md) apps for mailboxes, [your own domains](docs/self-hosting/domains.md), [tracking domains](docs/self-hosting/tracking-domains.md), [connecting an agent](docs/self-hosting/connect-an-agent.md) and [upgrades](docs/self-hosting/upgrades.md). Read [CHANGELOG.md](CHANGELOG.md) before every upgrade.

## Develop locally

You need Node.js 22 (`.nvmrc`) and pnpm 10 (Corepack picks the version in `package.json`). Everything runs against Cloudflare's local simulator and the fakes in `@ce/testing`; no account or real key is needed.

```bash
corepack enable && pnpm install
```

| Command                                    | What it does                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                 | Applies local migrations and starts the API, the app (<http://localhost:5173>) and the fakes; finish setup in the browser |
| `pnpm seed:demo`                           | Fills the local database with the running example, so every screen has data                                               |
| `pnpm verify`                              | Formatting, lint, type checks, unit tests, Workers tests and bundle budgets; every change must pass it                    |
| `pnpm test:e2e`                            | Browser tests with Playwright; run `pnpm --filter @ce/app exec playwright install chromium` once first                    |
| `pnpm screenshots`                         | Saves every app screen, light and dark, to `docs/screenshots/`                                                            |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | The parts of `pnpm verify` on their own                                                                                   |
| `pnpm build`                               | Builds every app                                                                                                          |

What each check runs is in [docs/deploy.md](docs/deploy.md).

## Repository layout

| Path                | What it is                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `apps/api`          | The API Worker (Hono): REST API, sign-in, webhooks, tracking hosts, MCP, queue consumers, Workflows, Durable Objects, cron |
| `apps/app`          | The web app (Vite and React), served as static files by its own Worker                                                     |
| `apps/site`         | The project site: landing page, docs and changelog, built from this repository's files                                     |
| `packages/core`     | Domain types, constants, events, errors and validation                                                                     |
| `packages/db`       | D1 schema, migrations and the workspace-scoped repository                                                                  |
| `packages/adapters` | Mail, discovery, finder, verifier, model and integration adapters: the only place provider APIs are called                 |
| `packages/client`   | Typed API client and React Query hooks, generated from the API's OpenAPI file                                              |
| `packages/ui`       | Components built on the design system                                                                                      |
| `packages/testing`  | Fakes, fixtures and the demo seed                                                                                          |
| `packages/config`   | TypeScript, ESLint and Prettier settings and the checks behind `pnpm verify`                                               |
| `design/`           | The design system (tokens, components, voice rules, logos, fonts, icons) and screen designs                                |
| `docs/`             | Product, architecture, self-hosting and operations docs, and the build plan                                                |
| `scripts/`          | Self-hosting setup, domain switch, restore drill, demo seed, screenshots and real-mailbox checks                           |

Each package's README says what it may import; `pnpm lint` enforces it.

## Architecture

Everything runs on Cloudflare, in two Workers:

- **Workers** run the API (Hono) and serve the web app.
- **D1** holds the data, one database, every query scoped to a workspace. **R2** holds raw messages, fetched pages and exports. **KV** holds short-lived caches. **Vectorize** keeps per-workspace memory for search.
- **Queues** carry events from an outbox, so a state change and its event commit together.
- **Durable Objects** serialise everything for one mailbox (tokens, sync, pacing, sends) and push live inbox updates.
- **Workflows** run one contact's sequence and one company's research, with retries and waits.
- **Workers AI**, through AI Gateway, writes drafts by default; you can add your own model provider key.
- **BuildBase** provides sign-in, workspaces, roles, billing, notifications and agent sign-in.

The details, including import rules and extension points, are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Agents over MCP

The API serves an MCP endpoint at `<api>/mcp`. An agent signs in through BuildBase as you, with your role's permissions, and sees only the mailboxes and threads you see. It can check the inbox, write and rewrite reply drafts, queue them for approval, and set up mailboxes, domains, offers, personas, sequences, companies and campaigns. No tool sends email, launches a campaign or approves anything; every change answers with the app screen it concerns. Setup and the full tool list: [docs/self-hosting/connect-an-agent.md](docs/self-hosting/connect-an-agent.md).

## Documentation

| Doc                                                      | What it covers                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| [docs/self-hosting/](docs/self-hosting/README.md)        | Running your own instance, from a fresh Cloudflare account          |
| [docs/configuration.md](docs/configuration.md)           | `MASTER_KEY`, what setup asks for, optional overrides               |
| [docs/DOMAINS.md](docs/DOMAINS.md)                       | Moving from workers.dev to your own domains                         |
| [docs/permissions.md](docs/permissions.md)               | Roles and permission keys, and the BuildBase console setup          |
| [docs/operations/restore.md](docs/operations/restore.md) | Backups and restoring the database                                  |
| [docs/deploy.md](docs/deploy.md)                         | Workers Builds settings and what each check runs                    |
| [docs/PRD.md](docs/PRD.md)                               | Users, goals, non-goals and principles                              |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)             | Code layout, import rules, data, events, adapters, testing, budgets |
| [docs/REFERENCE.md](docs/REFERENCE.md)                   | Behaviour tables: sync, triage, approval, unsubscribe, tracking     |
| [design/system/](design/system/README.md)                | The design system and voice rules                                   |
| [CHANGELOG.md](CHANGELOG.md)                             | What changed, and what each upgrade asks of self-hosters            |

## Contributing

Bug reports, fixes and docs are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it explains the plan the code is built from, how to propose a change, and the checks a pull request must pass. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](SUPPORT.md); for how decisions are made, [GOVERNANCE.md](GOVERNANCE.md).

## Security

Do not report vulnerabilities in public issues. Use a private GitHub security advisory, as [SECURITY.md](SECURITY.md) explains.

## Licence

coldmailer uses two licences (decision D-015, pending the maintainers' final review):

- **GNU AGPL-3.0** ([LICENSE](LICENSE)) for the apps and the rest of the repository unless a folder says otherwise. If you run a modified version as a network service, you must offer its source to the people who use it.
- **MIT** ([packages/client/LICENSE](packages/client/LICENSE)) for `packages/client`, the typed API client, so you can build your own tools on the API under any licence.

D-015 also names the adapter interfaces as MIT. They currently live inside `packages/adapters`, which is AGPL-3.0; until they move to a package of their own, treat them as AGPL-3.0 (CR-115 in `docs/plan/CHANGE-REQUESTS.md`).

Fonts, icons and copied example code keep their own licences, listed in [docs/SOURCES.md](docs/SOURCES.md).

## Maintainers and the build plan

This repository holds the plan and design the code is built from, in `docs/plan/`. Agents work through it one task per Claude Code session, following [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md): take the next task in `docs/plan/TASKS.md`, write tests named after its acceptance criteria, pass `pnpm verify`, and record the evidence. Anything outside a task becomes a change request in `docs/plan/CHANGE-REQUESTS.md`. Phase gates (G0 to G3) are approved only by a person.

| Path                           | What it is                                                      |
| ------------------------------ | --------------------------------------------------------------- |
| `docs/plan/FEATURES.md`        | Features and their acceptance criteria                          |
| `docs/plan/TASKS.md`           | Tasks in run order, with status, file rules and done checks     |
| `docs/plan/CHECKLISTS.md`      | The checks tasks must pass                                      |
| `docs/plan/CONSTANTS.md`       | Every policy number                                             |
| `docs/plan/DECISIONS.md`       | Settled choices, defaults awaiting review, allowed dependencies |
| `docs/plan/CHANGE-REQUESTS.md` | Anything raised outside a task                                  |
| `docs/gates/`                  | Gate reviews                                                    |
