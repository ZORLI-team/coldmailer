# Decisions

Settled choices. Items marked _default, pending review_ are in force until a person changes them. Never reopen a decided item inside a task; file a change request instead.

## D-001 Infrastructure

**Status:** decided

Everything runs on Cloudflare. Outside services are limited to BuildBase, the user's mail providers and opt-in adapters enabled with the user's own key.

Why: Owner requirement; one deploy target; self-hostable.

## D-002 Identity, workspaces and billing

**Status:** decided

BuildBase via @buildbase/sdk 1.2.x for sign-in, workspaces, roles, billing, credits, notifications, collections and agent sign-in.

Why: Avoid rebuilding platform features.

## D-003 Front end

**Status:** decided

A Vite + React single-page app built to static files, started from BuildBase's admin-dashboard example (MIT).

Why: Static export that runs anywhere; Next.js static export would drop needed server features.

## D-004 API

**Status:** decided

One Hono Worker holding the API, webhooks, tracking hosts, MCP, queue consumers, Workflows, Durable Objects and cron.

Why: One deploy, shared bindings; split later if needed.

## D-005 Repository

**Status:** decided

pnpm workspaces with Turborepo; apps/app, apps/api, apps/site and packages/*.

Why: Shared design system, types and docs.

## D-006 Database and ORM

**Status:** decided

D1 with Drizzle. Prisma is not used because D1 transactions are needed for the outbox and Prisma does not support them on D1.

Why: Atomic state-plus-event writes.

## D-007 Architecture style

**Status:** decided

Event-driven with a transactional outbox, idempotent handlers, retries by failure kind and dead letters.

Why: Automatic retries, traceability.

## D-008 Cold sending

**Status:** decided

Cold mail is sent only from mailbox adapters (Gmail, SMTP); ESPs never carry cold mail.

Why: ESP terms forbid cold outreach.

## D-009 Gmail sync mode

**Status:** decided

History polling by default; Pub/Sub push optional per Google app.

Why: Avoid a Google Cloud dependency by default.

## D-010 Default model

**Status:** superseded by D-027

Workers AI by default through AI Gateway; other providers opt-in with keys.

Why: Stay on Cloudflare by default.

## D-011 Tracking

**Status:** decided

Open and click tracking off by default, opt-in per campaign, step and link through a branded tracking domain; never opens for France.

Why: Deliverability and privacy law.

## D-012 Session transport

**Status:** decided

HttpOnly session cookie set by the API; app and API share a registrable domain.

Why: Secure sign-in for a static app.

## D-013 Discovery

**Status:** default, pending review

CSV and domain-list import by default; outside discovery, finder and verifier adapters are opt-in.

Why: Cloudflare-only default; owner may pick a default provider.

Approved by the owner on 2026-11-19 at gate G2 (CR-071, CR-074): Exa is the first discovery adapter, Hunter's Email Finder the first finder and ZeroBounce's validate API the first verifier (it takes its key in the query string, so no error or log carries the request's address). Each stays off until a workspace turns it on and adds its own key; their settings screens are T-079's. An import holds at most IMPORT_ROWS_MAX (1,000) rows for launch; a queue-backed import for larger files is planned later.

Superseded by the owner on 2026-12-22 (CR-147): the outside discovery, finder and verifier adapters are removed. CSV and domain-list import, saved pages and the built-in address checks are the only sources.

Extended by D-028: a built-in company list, held in the instance's own storage.

## D-014 Product name and package scope

**Status:** decided by the owner on 2026-12-22

The product is named Zorli. The name lives in `packages/brand/src/config.ts` (CR-120, CR-149). The package scope stays @ce, which no user sees.

Why: Rename is a mechanical change before launch.

## D-015 Licence

**Status:** default, pending review

AGPL-3.0 for apps; MIT for packages/client and adapter interfaces.

Why: Protect the hosted product while letting others build adapters.

## D-016 Hosted AI keys

**Status:** superseded by D-027

Hosted workspaces use Workers AI on credits by default and may add their own keys.

Why: Works on sign-up with no setup.

## D-017 Runtime and language

**Status:** decided

Node 22 LTS for tooling, TypeScript 5 strict, Workers compatibility date pinned per release.

Why: Predictable builds.

## D-018 Allowed runtime dependencies

**Status:** decided

Only the packages in allowed_dependencies may appear in any package.json dependencies. Another decision may extend the list with its own allowed_dependencies. Dev-only tooling is unrestricted.

Why: Keeps the dependency surface small and reviewable, and keeps outside services out.

Allowed runtime dependencies (dev-only tooling is unrestricted):

- `@ce/*`
- `@buildbase/sdk`
- `hono`
- `@hono/zod-openapi`
- `zod`
- `drizzle-orm`
- `postal-mime`
- `agents`
- `react`
- `react-dom`
- `@tanstack/react-router`
- `@tanstack/react-query`
- `@tanstack/react-table`
- `@radix-ui/*`
- `class-variance-authority`
- `clsx`
- `tailwind-merge`
- `tailwindcss`
- `tw-animate-css`
- `lucide-react`
- `cmdk`
- `date-fns`
- `sonner`
- `react-hook-form`
- `@hookform/resolvers`
- `recharts`
- `astro`
- `@astrojs/starlight`

## D-019 Staging hosts

**Status:** decided

Staging runs on workers.dev: the app and API Workers on the same account subdomain, so they are one site for cookies. No real prospects are emailed until official domains are connected (docs/DOMAINS.md).

Why: Start without domains; workers.dev links are distrusted by spam filters.

## D-020 How agents work

**Status:** decided

Agents work in Claude Code sessions, one task per session, following AGENTS.md and docs/plan/TASKS.md. Variables and secrets live in Cloudflare (set by a person in the dashboard); agents never see or write their values, and test only against fakes.

Amended 2026-11-15 by the owner: agents may create and configure Cloudflare resources (Workers, D1, R2, KV, Queues and their bindings) with the API token in the session's `CLF_ADMIN_TOKEN` environment variable, passed to Wrangler as `CLOUDFLARE_API_TOKEN` for each command. The token is never printed, logged, or written into code, docs, tests or commits. Agents create only what their task names, never delete or change a resource they did not create in that task, never set variable or secret values, and never email a real prospect from staging.

Why: Unattended work with bounded authority; secrets stay in Cloudflare. The owner prefers agents to create the staging infrastructure rather than doing it by hand.

## D-021 Fonts

**Status:** decided

Hanken Grotesk and Newsreader are self-hosted as woff2 from the pinned google/fonts commit (OFL).

Why: No outside font requests.

## D-022 Evaluation data

**Status:** decided

Real anonymised samples live in data/eval/ and are provided by the owner. Synthetic sets live in data/eval/synthetic/ and can never satisfy a gate on their own.

Why: A model graded only on data it invented proves little.

Approved by the owner on 2026-11-19 at gate G2 (CR-073, CR-075): `pnpm eval:real` lives in `apps/api/src/features/fit/eval/real/` and takes `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the person's shell (docs/EVALUATION-DATA.md); T-081 adds angles to it. G2 was approved with the real-data steps waived (the 50-company sample and `pnpm eval:real` on the owner's sets); both are owed before G3 (T-070 step 3).

## D-023 UI implementation and icons

**Status:** decided

packages/ui builds on the shadcn/ui components (Radix primitives, Tailwind CSS v4) from BuildBase's admin-dashboard, restyled through the design system's shadcn-theme.css mapping; product components are the system's own. Lucide 1.64.0 (lucide-react) is the only icon set, one icon per meaning as listed in design/system/components/Icons. axios, @radix-ui/react-icons and react-top-loading-bar are removed.

Why: Accessible, tested primitives instead of hand-built ones; one source of visual truth in the tokens.

## D-024 Self-onboarding and configuration

**Status:** decided

Decided 2026-11-15 by the owner. A deployment needs as few environment variables as possible. The only required Worker secret is `MASTER_KEY` (it wraps the vault and cannot live in D1). Everything else is either derived at runtime (the API's own base URL from the request; the app's origin from the request and the same workers.dev or registrable domain) or entered by the first admin in the in-app setup flow and kept in instance settings or the vault (BuildBase ids and secrets, extra app origins, webhook secret). The first-run claim stays protected: instead of a person-set `SETUP_TOKEN`, the API may generate a one-time setup code at first boot, store only its hash, and show it in the Worker logs, as long as the setup flow explains where to find it. Variables that exist today (`API_BASE_URL`, `APP_ORIGINS`, `BUILDBASE_*`, `SETUP_TOKEN`, the App Worker's `API_BASE_URL`) become optional overrides or are removed. `pnpm dev` must let a person sign in and finish setup end to end against the fakes.

Every task that adds or changes a screen saves screenshots of each screen it touches, light and dark at 375 and 1280 px, to `docs/screenshots/<screen>/`, and lists them in its evidence. `docs/screenshots/**` is always editable.

Why: Self-hosters should deploy one build, open it, and be guided through setup without editing dashboard variables; screenshots let the owner review the product without running it.

## D-025 SMTP and IMAP client

**Status:** decided

Recorded 2026-11-16 by T-026 (F-020). The SMTP and IMAP adapter speaks both protocols with its own small clients in `packages/adapters/src/mail/smtp-imap/` (`smtp/session.ts`, `imap/session.ts`, `imap/mailbox.ts`) over Workers' TCP sockets (`connect()` from `cloudflare:sockets`), instead of an outside library. They cover only what the adapter needs: SMTP submission on 465 (TLS) or 587 (STARTTLS required), EHLO, AUTH PLAIN or LOGIN, MAIL, RCPT, DATA; IMAP4rev1 on 993 (TLS) with LOGIN, LIST (SPECIAL-USE `\Sent`), EXAMINE, UID SEARCH, UID FETCH with BODY.PEEK and APPEND with literals (UIDPLUS's APPENDUID when offered). Every wait is bounded by MAIL_SERVER_TIMEOUT_SECONDS. No runtime dependency is added; MIME is rendered by the shared `renderMime` and read by `postal-mime` (D-018).

Why: D-018 allows no SMTP or IMAP package, and the common Node clients (nodemailer, imapflow) depend on Node's `net` and `tls` modules rather than Workers sockets. A narrow client is small, fully tested against the fakes in `@ce/testing` and the shared contract suite, and keeps the dependency surface unchanged.

Approved by the owner on 2026-11-16 at gate G1 (CR-044). Because these clients are our own protocol and TLS code, T-069 (security and performance pass) does a security review of them: transport security (TLS from the first byte on 465 and 993, STARTTLS required on 587, never a password before TLS), the parsing of server answers and IMAP literals, the timeouts, and the error mapping.

## D-026 Scheduling tools: Cal.com and Calendly

**Status:** decided

Recorded 2026-12-22 by CR-158; it takes effect when that change is merged. A workspace may connect the user's own Cal.com (cal.com or one they host) or Calendly, so a booking marks the meeting and stops the emails to that company. This is the one kind of outside tool added after CR-147 removed the optional integrations, and it stays narrow:

- Off until a user connects it. Nothing is sent to the tool about prospects, emails or campaigns.
- Cal.com is never called: the user adds the webhook there themselves. Calendly has no screen for webhooks, so it is called with the user's own token for three things only: whose token it is, making the subscription, and ending it.
- Every delivery is signed with a secret of that connection, checked before the body is read. Only the booking's id, its start time and the address of an attendee the workspace already knows are kept; a booking by anyone else is not stored.
- No runtime dependency is added: the adapters are in `packages/adapters/src/scheduling/`.

Why: a booking is the clearest sign that outreach worked, and an email that keeps chasing someone who has just booked is the most visible way to get it wrong. The two tools cover most of what users book with, and both push bookings, so nothing is polled.

## D-027 No AI of its own

**Status:** decided by the owner (2026-12-24, CR-186)

The product runs no AI model and holds no AI key. Research, first emails, reading replies and answering them are tasks for the agents people connect over MCP, on their own plan with the agent's provider. The product prepares the material, gives each task to one agent, checks the result in code, and keeps what a prospect would see behind a person. A task type that is switched off is a person's work. This supersedes D-010 and the hosted AI keys above.

Why: people already pay for a capable agent; one path is simpler to test, explain and run than two, and no customer's key or prompt has to be kept.

## D-028 A company list of our own

**Status:** default, pending review (2026-12-25, CR-195)

Find companies searches a copy of Overture Maps Places that the instance's operator loads into its own R2 bucket. Nothing outside is called while the product runs, and no key or account is needed. Apollo and Google Places are not used: their terms rule out a product like this one, or keeping what is found.

Why: the owner asked for a built-in way to find companies; open data gives one without a new outside service.

People Data Labs' free company list (CC BY 4.0) is the second source, for industry and company size (CR-198). The owner chose this on 2026-12-25. It is optional, and the operator downloads it, because its form asks them to accept a policy.

## D-029 Blocklists: NordSpam by itself, Spamhaus by hand

**Status:** default, pending review (2026-12-27, CR-252)

Each sending domain is looked up on NordSpam's domain blocklist when its DNS records are checked. The lookup goes through the instance's DNS resolver, needs no key or account, and tells the list only the domain's name. NordSpam allows [free commercial use](https://www.nordspam.com/usage/) up to 10,000 queries a day; a check asks for three names, two of which are the same for every domain.

Not asked, because their free terms rule out a product like this one: Spamhaus (its [free service](https://www.spamhaus.com/terms-of-use-fair-use-policy-for-free-data-query-service/) is for non-commercial use), [SURBL](https://surbl.org/usage-policy) (not in fee-charging products) and [URIBL](https://uribl.com/datafeed_faq.shtml) (commercial services need a data feed). The Sending domains screen links to Spamhaus's own checker instead. The owner chose on 2026-12-27 to add no paid check.

Why: a listing is a reason for spam placement that no bounce explains. NordSpam is small, so a clear answer proves little; the screen says so, and a listing never pauses sends.
