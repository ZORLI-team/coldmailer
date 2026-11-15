# Product requirements

An open-source, AI-native cold email system. It researches prospects from a persona, drafts outreach that cites its evidence, sends from the user's own mailboxes, and turns replies into approved answers in one inbox. It runs entirely on Cloudflare, uses BuildBase for accounts and billing, and is offered both as a hosted service and for self-hosting.

Feature details, acceptance criteria and limits live in `docs/plan/FEATURES.md`. This document explains the product; the plan files are the contract.

## Users

| Role | Who | Main job |
| --- | --- | --- |
| Founder | Runs outreach for their own product, alone | Find the right companies and get replies without hiring an SDR |
| Team member | Sales or growth person in a team workspace | Work a shared inbox and campaigns |
| Agency operator | Runs outreach for several clients | One workspace per client, client people approving drafts |
| Reviewer | A client or manager who approves | Approve or edit drafts, nothing else |
| Workspace admin | Owns a workspace | Mailboxes, domains, sending rules, models, members |
| Instance admin | Runs a self-hosted install or our hosted service | Provider apps, defaults, health |

## Problems we solve

1. Finding companies that actually fit takes hours of manual research.
2. Personalisation is either shallow or invented; prospects notice both.
3. Replies get missed, and sequences keep emailing people who already answered.
4. Cold email tools are closed, expensive and hosted elsewhere; teams cannot audit or own them.
5. Deliverability damage happens quietly until a domain is burned.

## Goals for the first public release

- A new user goes from sign-up to a first approved send in under 30 minutes (hosted).
- Every claim about a prospect in a draft points to a saved source.
- A reply stops the sequence for everyone at that company before the next step can send.
- Every reply is drafted by AI and sent only after a person approves, unless autopilot is turned on for that intent.
- One Cloudflare deploy runs the whole product; self-hosting needs a Cloudflare account, a BuildBase organization and the user's mail provider.

## Non-goals for the first release

- LinkedIn automation (manual tasks only).
- Built-in mailbox warm-up network.
- Buying or reselling contact data.
- Sending cold email through ESPs (Mailgun, Resend, SES); they only carry system and opt-in mail through BuildBase.
- Native mobile apps (the web app is responsive and BuildBase push covers alerts).
- Languages other than English in the interface (drafts can be in the prospect's language).

## Principles

1. **Evidence or nothing.** No claim about a prospect without a stored snippet behind it.
2. **People approve what goes out** until they choose otherwise.
3. **Private by default.** Only outreach mail is stored; personal mail is skipped before storage.
4. **Cloudflare only.** No outside infrastructure; outside services are limited to BuildBase, the user's mail providers and opt-in adapters.
5. **Safe defaults.** Tracking off, human-volume caps, automatic pauses on bounces.

## Scope by phase

| Phase | Weeks | Gate | Epics |
| --- | --- | --- | --- |
| P0 Foundation | 1 to 2 | G0: sign in, switch workspace, see the app shell; events visible in the explorer | Platform foundation, Design system and app shell, Accounts and access |
| P1 Send and receive | 3 to 6 | G1: stop-on-reply holds over 500 simulated sends; a real mailbox round trip works | Mailboxes and sending, Inbox and AI replies, Sequences |
| P2 AI research | 7 to 11 | G2: most angles pass review unedited on a 50-company sample | Prospecting and research |
| P3 Launch | 12 to 15 | G3: a stranger deploys from the README; security checklist passes | Tracking and deliverability, Integrations and agents, Hosting and operations |

## Epics

### E1 Platform foundation (F-001 to F-010)
Monorepo and tooling, the spec tooling that drives agents, core primitives (constants, errors, ids, logging), D1 data layer with workspace scoping, the event bus with outbox, retries and dead letters, observability with correlation ids and the event explorer, the API Worker skeleton, the vault, first-run setup and console-managed settings.

### E2 Accounts and access (F-011 to F-013)
BuildBase sign-in on the Worker, workspace provisioning from BuildBase webhooks, roles and custom permissions, the ownership and sharing model (personal, shared, instance) and member-leave transfers.

### E10 Design system and app shell (F-014 to F-016)
The `@ce/ui` package from the Cold Email System design system (self-hosted fonts, light and dark tokens, nine components), the static app shell built from BuildBase's Vite admin-dashboard example, and the typed API client.

### E3 Mailboxes and sending (F-017 to F-024)
Provider apps managed in the console (any number of Google and Microsoft apps), mailbox connection, the Gmail and SMTP/IMAP adapters, the mailbox coordinator (tokens, pacing, health), sending domains with DNS checks, suppression and unsubscribe, and the single send interface with templates and signatures.

### E4 Inbox and AI replies (F-025 to F-031)
Inbound sync and threading, the model layer (any model through one interface; Workers AI by default), triage, the unified inbox with search, reply drafting from ten context layers, approval and in-thread sending, and notifications.

### E5 Sequences (F-032)
Versioned multi-step sequences run by one Workflow per enrolled contact, stopping the moment a reply lands.

### E6 Prospecting and research (F-033 to F-043)
Offers, personas and the persona builder agent, the shared template library from BuildBase Collections, prospect import and discovery, the research Workflow, fit scoring, contact finding and verification, the angle writer with evidence checks, the review queue, campaigns, results, and company ownership with do-not-contact imports.

### E7 Tracking and deliverability (F-044 to F-047)
Microsoft 365 mailboxes, branded tracking domains, link and open tracking (off by default), and machine-versus-person classification of opens and clicks.

### E8 Integrations and agents (F-048 to F-049)
Outgoing webhooks, the public API with keys, and the MCP endpoint for AI agents.

### E9 Hosting and operations (F-050 to F-054)
Hosted mode (plans, credits, quotas), self-host deployment, data rights (export and delete a person everywhere), backups, and the project site and docs.

## Limits that shape the product

All numbers are in `docs/plan/CONSTANTS.md`; these are the ones users feel.

| Limit | Default | Why |
| --- | --- | --- |
| Sends per warmed mailbox per day | 30 | Human volume |
| New mailbox ramp | 5 a day, plus 2 a day | Reputation builds slowly |
| Spacing between sends | 4 to 9 minutes, random | No bursts |
| Send window | 08:00 to 17:30, Monday to Friday, prospect's time | Working hours |
| Mailboxes per sending domain | 3 | Limits damage from one domain |
| Mailbox pause | Bounces above 3% over 7 days | Stop damage early |
| Undo window after approval | 30 seconds | Catch mistakes |
| First email length | 120 words, no links | Deliverability |
| Triage confidence for automatic labels | 0.7 | Below it a person decides |
| Catch-up sync | Every 15 minutes | Missed notifications |
| Research page budget | 8 pages per company | Cost and politeness |

## Hosting constraints

- Workers Paid plan required (Workflows, Queues, D1 limits).
- Staging runs on workers.dev until official domains are connected; no real prospects are emailed from staging.
- App and API share a registrable domain (cookie sign-in).
- Gmail mailbox reading needs Google's restricted scopes: self-hosters register an Internal Google app; the hosted service needs Google's verification and security assessment before launch.
- Open tracking is never applied to recipients in France and is suggested off for the EU and UK.

## Success metrics

| Metric | Target at launch |
| --- | --- |
| Time from sign-up to first approved send (hosted) | Under 30 minutes, median |
| Drafts sent without edits | Above 50% |
| Replies that reached a sequence step after the reply arrived | 0 |
| Messages misfiled to the wrong thread | Under 1% |
| Self-host deploy from README by a new person | Under 60 minutes |
| Dead letters unresolved for more than a day | 0 |

## Open decisions (defaults in force)

See `docs/plan/DECISIONS.md`. Items marked default, pending review: product name and package scope (`@ce` until named), licence (AGPL-3.0 for apps, MIT for `packages/client` and adapter interfaces), first discovery provider (CSV and domain lists only), hosted AI keys (Workers AI on credits by default).

## Glossary

- **Angle:** the use case and pain hypothesis written for one contact, backed by evidence.
- **Coordinator:** the Durable Object that owns one mailbox's tokens, sync and pacing.
- **Enrolment:** one contact moving through one campaign's sequence.
- **Evidence:** a quoted snippet saved from a prospect's own pages.
- **Gate:** the human approval that ends a phase.
- **Persona:** the versioned description of who to target and why.
- **Provider app:** one OAuth registration (Google or Microsoft) used to connect mailboxes.
- **Suppression:** the account-wide do-not-contact list.
