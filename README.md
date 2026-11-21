# coldmailer: plan and design

Open-source, AI-native cold email that runs on Cloudflare: it researches prospects, writes outreach where every claim cites a quote from the prospect's own site, sends from your own mailboxes, and drafts every reply for you to approve. This repository holds the plan, the design and the code built from them, one task per Claude Code session.

## Self-hosting

Run your own instance on your own Cloudflare account: `docs/self-hosting/README.md` walks through it (about an hour). One script creates every Cloudflare resource and deploys both Workers, applying database migrations first:

```bash
node scripts/setup-cloudflare.mjs --deploy
```

The only secret you set is `MASTER_KEY`; everything else is entered on the app's setup page. The guides also cover BuildBase, the Google and Microsoft apps for mailboxes, your own domains, tracking domains and upgrades.

## Working on the code

You need Node.js 22 (`.nvmrc`) and pnpm 10 (Corepack picks the version in `package.json`).

```bash
corepack enable
```

```bash
pnpm install
```

```bash
pnpm verify
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Applies local migrations and starts the API, the app (<http://localhost:5173>) and the fakes; open the app and finish setup in the browser (`docs/configuration.md`) |
| `pnpm screenshots` | Saves every app screen, light and dark at 375 and 1280 px, to `docs/screenshots/` |
| `pnpm verify` | Formatting, lint, type checks, unit tests, Workers tests and bundle budgets; the Cloudflare build runs it before every deploy |
| `pnpm lint` | ESLint, including the import rules from `docs/ARCHITECTURE.md` |
| `pnpm typecheck` | Strict TypeScript in every package |
| `pnpm test` | Unit tests (`pnpm test --coverage` for coverage) |
| `pnpm build` | Builds every app |

| Code | What it is |
| --- | --- |
| `apps/api` | The API Worker (Hono) |
| `apps/app` | The web app (Vite and React, static) |
| `packages/core`, `db`, `adapters`, `ui`, `client`, `testing` | Shared packages; each README says what it may import |
| `packages/config` | TypeScript, ESLint and Prettier settings, the lint rules and the checks behind `pnpm verify` |
| `docs/deploy.md` | Workers Builds settings for each Worker |
| `docs/configuration.md` | The one required secret (`MASTER_KEY`), what setup asks for and the optional overrides |
| `docs/self-hosting/` | Self-hosting guides; `scripts/setup-cloudflare.mjs` creates the resources and deploys |

## The plan

| Path | What it is |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md` | How agents work through the plan |
| `docs/PRD.md` | Users, goals, non-goals, epics, limits, metrics, gates |
| `docs/ARCHITECTURE.md` | Layout, import rules, extension points, data, events, adapters, models, UI, testing, budgets |
| `docs/REFERENCE.md` | Behaviour tables the features point to |
| `docs/SOURCES.md` | Pinned outside code, fonts and icons |
| `docs/DOMAINS.md` | Moving from workers.dev to your own domains |
| `docs/EVALUATION-DATA.md` | The real data you provide for two quality checks |
| `docs/plan/FEATURES.md` | 54 features, 203 acceptance criteria |
| `docs/plan/TASKS.md` | 76 tasks in run order, with status, file rules and done checks |
| `docs/plan/CHECKLISTS.md` | Coding, architecture, data, events, security, AI, UI, testing, performance, docs, gate |
| `docs/plan/CONSTANTS.md` | Every policy number |
| `docs/plan/DECISIONS.md` | Settled choices, defaults awaiting review, allowed dependencies |
| `docs/plan/CHANGE-REQUESTS.md` | Where agents raise anything outside a task |
| `design/system/` | The Cold Email System design system 3.1: tokens, 41 components, brand book, logos, fonts, Lucide icons, shadcn mapping |
| `design/screens/` | Screen and website designs from the design canvas (canvas source files; view them on the canvas) |

**Phases:** P0 Foundation (T-001 to T-020, gate G0), P1 Send and receive (to T-042, gate G1), P2 AI research (to T-055, gate G2), P3 Launch (to T-070, gate G3).

**Configuration:** a deployment needs one secret, `MASTER_KEY` on the API Worker; everything else is derived or entered on the app's setup page (decision D-024, `docs/configuration.md`). Cloudflare holds that secret and any optional overrides; agents never handle their values. Agents may create Cloudflare resources with the owner's token (decision D-020). Product name: "Footnote" is the working brand in the design until decision D-014 names it.
