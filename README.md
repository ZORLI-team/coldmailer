# coldmailer: plan and design

Open-source, AI-native cold email that runs on Cloudflare: it researches prospects, writes outreach where every claim cites a quote from the prospect's own site, sends from your own mailboxes, and drafts every reply for you to approve. This folder holds the plan and the design; the code is built from it, one task per Claude Code session.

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
| `docs/plan/TASKS.md` | 75 tasks in run order, with status, file rules and done checks |
| `docs/plan/CHECKLISTS.md` | Coding, architecture, data, events, security, AI, UI, testing, performance, docs, gate |
| `docs/plan/CONSTANTS.md` | Every policy number |
| `docs/plan/DECISIONS.md` | Settled choices, defaults awaiting review, allowed dependencies |
| `docs/plan/CHANGE-REQUESTS.md` | Where agents raise anything outside a task |
| `design/system/` | The Cold Email System design system 3.1: tokens, 41 components, brand book, logos, fonts, Lucide icons, shadcn mapping |
| `design/screens/` | Screen and website designs from the design canvas (canvas source files; view them on the canvas) |

**Phases:** P0 Foundation (T-001 to T-020, gate G0), P1 Send and receive (to T-042, gate G1), P2 AI research (to T-055, gate G2), P3 Launch (to T-070, gate G3).

**Configuration:** Cloudflare holds every variable and secret (Workers settings and Workers Builds); agents never handle them. Product name: "Footnote" is the working brand in the design until decision D-014 names it.
