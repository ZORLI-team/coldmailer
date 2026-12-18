# Research: four ideas from Sellbird

18 December 2026. Requested by the owner: "lets add this to plan, dont start working on it yet, but do some good reserach on each of those". Nothing here is built. Each idea is a change request in `docs/plan/CHANGE-REQUESTS.md` (CR-140 to CR-143). Each one stays open until the owner decides, because each needs a decision that `DECISIONS.md` does not cover yet.

The source is Sellbird (`github.com/ethanplusai/sellbird`, v0.5.0, read at its 11 December 2026 commit) and this repository at `main`. Outside facts were checked on the web on 18 December 2026 and are linked where they appear. Nothing was run.

## Summary

| # | Idea | What Zorli already has | The real gap | Fit with our rules | Suggested order |
| --- | --- | --- | --- | --- | --- |
| 1 | Free prospecting | People from saved pages (JSON-LD, team cards, mailto), pattern learning, MX checks, Hunter and ZeroBounce as opt-in adapters | No free **list source**. A new user has to bring a CSV or an Exa key. The "valid" label is also looser than Sellbird's (see 1.4) | OpenStreetMap's public Overpass server **forbids commercial use**, so it can't back the hosted plan. Overture Maps Places can, as a monthly copy held in R2 | 4th (most infrastructure) |
| 2 | Signals as targeting | Raw HTML of up to 8 pages per company is already cached in R2. Browser Run is bound. Fit scoring runs hard rules before the model | No catalog of named, checkable facts, and nothing a person confirms before collection | Strong. Every signal can be a stored snippet, which suits the evidence rule. Most signals need no new outside service | **1st** |
| 3 | Lives inside the agent | Remote MCP at `/mcp` with BuildBase OAuth. Tools are role-scoped and answer with `app_url` | Answers are text only: no cards in chat, no app in the side panel | Good. Our MCP server is remote, so cards can show in claude.ai on web, desktop and mobile, and in ChatGPT. Sellbird's local server can't reach those. Open question: does BuildBase's agent stack pass `_meta` and serve `ui://` resources? | **2nd** |
| 4 | Breadth | Booking link in drafts, `meeting_request` intent, outgoing webhooks, HubSpot, Slack | No inbound lead intake, no booking confirmation, no texting, mentions or social | Inbound leads and booking fit well, and Zorli is always online, which Sellbird is not. Texting, mentions and social mostly don't fit | 3rd (leads and booking only) |

---

## 1. Free prospecting that produces a list

### 1.1 What Sellbird does

- **Discovery menu** (`sellbird/collectors/discover.py`). The free default is OpenStreetMap through Overpass (`overpass-api.de` and `overpass.kumi.systems`), with Nominatim for geocoding at one request a second. It maps friendly terms to OSM tags (`roof` → `craft=roofer`, `dentist` → `amenity=dentist`, …) and refuses a term it can't map rather than returning junk. The paid options are DataForSEO Listings (~$0.37 per 1,000), DataForSEO SERP and Maps, Serper and Scavio. Each paid search shows an estimate first and stops at a spend cap.
- **Its own stated limits.** "OSM maps premises, so service-area businesses (roofers, HVAC, plumbers) are heavily under-represented … under 2,000 roofers for the entire US." The code also carries a long note on mirrors that hold only a regional extract and silently return empty lists.
- **People** (`collectors/people.py`, ~1,000 lines). It reads owners from team cards, prose ("owned and operated by…", in English and French), schema.org and surnames in a firm's name. It allows at most two people per company.
- **Email** (`integrations/email_finder.py`). It learns the domain's pattern once (from cache, Hunter's free domain search, addresses on the site, or a default, which is `{f}` for small businesses). It then verifies **one** candidate with Reoon (free tier), ZeroBounce (for Google and Microsoft domains), Hunter, or SMTP for small self-hosted servers. Catch-all domains count as `risky`. Every address is `verified`, `risky`, `guess` or `invalid`, and a `guess` is never sent.

### 1.2 What Zorli already has

- F-039 already finds people on saved pages: JSON-LD `Person`, team cards, and mailto and plain-text addresses (`apps/api/src/features/contacts/find/people.ts`), up to MAX_CONTACTS_PER_COMPANY (3). It also learns patterns (`find/patterns.ts`) and checks syntax, free mail, MX and pattern (`checks/run.ts`).
- D-013: discovery is CSV and domain lists by default. Exa, Hunter and ZeroBounce are opt-in, and each needs a workspace key. Imports are capped at IMPORT_ROWS_MAX (1,000).

So owner finding is mostly covered already. **The gap is the list itself.** A user with no CSV and no Exa key has nothing to research.

### 1.3 Free sources, checked

| Source | Licence and terms | Contents | Can Zorli use it? |
| --- | --- | --- | --- |
| OSM via public Overpass | ODbL data, but the main instance's policy says "Usage in commercial apps and websites is against the usage policy in pretty much all cases" and points commercial users to paid instances ([OSM wiki: Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API)) | Premises with tags. Sparse for trades without a storefront | **Not for hosted.** Borderline for self-host. Every request would also come from shared Cloudflare egress IPs, which Overpass rate-limits per IP. And it's an outside service that AGENTS.md doesn't allow |
| **Overture Maps Places** | CDLA Permissive 2.0 or Apache 2.0, depending on the source. Contains no OSM data ([Overture places guide](https://docs.overturemaps.org/guides/places)) | ~88 million places with `websites`, `emails`, `phones`, `socials`, `taxonomy`, `confidence`. Monthly Parquet releases on S3 and Azure (latest `2026-12-16.0`) | **Yes, as a copy we hold.** No runtime call to anyone, so it fits "Cloudflare only" |
| Foursquare OS Places | Apache 2.0 with attribution. Since October 2025, new releases come only through a portal with a token (Iceberg), Snowflake or a gated Hugging Face dataset ([Foursquare](https://foursquare.com/resources/blog/data/evolving-fsq-open-source-places/)) | 100M+ POIs | Possible, but needs an account and a token for every refresh. Second choice |

### 1.4 What to build (proposal, CR-140)

1. **An "open places" discovery adapter** behind the existing `DiscoveryAdapter` interface (AC-F036-3). Unlike the others it's on by default, because it calls no outside service.
   - A monthly job (a script a person runs, or a scheduled GitHub Action) reads the new Overture release with DuckDB. It keeps places that have a website, splits them by country and category, and writes compact shards to R2 (for example `places/<release>/<country>/<category>.ndjson.gz`), plus an index file.
   - The Worker reads one shard, filters by region or radius and the persona's categories, removes suppressed and existing domains, and writes companies through the normal import path (dedupe, do-not-contact, IMPORT_ROWS_MAX).
   - R2 SQL could query Iceberg tables in place, but it's in open beta and documented only through Wrangler ([R2 SQL](https://developers.cloudflare.com/r2-sql)). Shards are simpler and need no new binding.
   - Attribution for each source goes in the app's notices and `docs/SOURCES.md`.
2. **Add Reoon as a second verifier adapter** (cheaper than ZeroBounce, with a free tier). It stays opt-in with the workspace's own key, like ZeroBounce.
3. **Tighten what "valid" means.** Today `verdict.ts` marks an address `valid` when it only matches the learned pattern (`pattern_match`). Sellbird would call that a `guess` and never send to it until a verifier agrees. Proposal: add a `guess` status, or make pattern-only addresses `risky`, so bounces stay low on new mailboxes. This changes AC-F039-3's meaning, so the owner should decide.
4. **SMTP probing is out.** Workers can't open outbound connections on port 25 ([Cloudflare TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)). Sellbird's own code says probing "is largely dead against Google Workspace and Microsoft 365" anyway.

**Decisions needed:** a new data source under D-013 (Overture copy, on by default); where the monthly job runs; whether `guess` becomes a status.
**Risks:** Overture's coverage of small service businesses is unmeasured. Before building, sample 3 to 5 target categories and cities and count how many places have websites. Shards for big countries need size checks against Worker memory, so split by region if needed.

---

## 2. Signals as targeting

### 2.1 What Sellbird does

- **A catalog of 29 signals** (`sellbird/signals.py`). Each has a plain description, its cost and a collector. Nothing is collected until the user confirms it, and 26 are free. Each signal is stored as an observation row, not a column, so a new signal needs no migration and keeps history.
- **The free ones are regex over HTML already fetched** (`collectors/profile.py`): Google Ads tags (`AW-`, `googleadservices`), Meta pixel (`fbevents.js`, `fbq('init')`), booking widgets (Calendly, Acuity…), tech stack, the agency credited in the footer, missing schema markup, stale blog, page count, AI crawlers blocked in robots.txt.
- **Hiring** (`collectors/ats.py`). When a site links a Greenhouse, Lever, Ashby or Workable board, it reads that board's public JSON feed with one request and matches roles to the ICP.
- **Fit** (`fit.py`): sector 20 + decision maker 30 + reachable 25 (verified 25, risky 12, guess 5) + buying signal 25. Computed on read, never stored.
- **Its own warning** (`site_facts.py`): `NO_ONLINE_BOOKING` "called a bookable business unbookable in about half of the cases checked". So absence signals are kept out of the email writer and used only for targeting.
- Paid signals (SERP rank, Maps rank, local pack) come from DataForSEO.

### 2.2 Why this fits Zorli well

- **The pages are already there.** The research workflow stores the raw HTML of up to RESEARCH_MAX_PAGES (8) pages in R2 (`pages/<domain>/<hash>.html`, `workflows/research/fetch/cache.ts`). Running signal detectors over that HTML costs no new fetches.
- **Browser Run is already bound** (`BROWSER` in `apps/api/wrangler.jsonc`). Rendering a page in a real browser catches widgets that load late, which is exactly Sellbird's 50% error. We can require a rendered check before an absence signal counts.
- **The evidence rule suits it.** A positive signal is a quote: the script URL or the tag that matched, on a page we saved. It can become an evidence row the angle writer cites ("You're running Google Ads", with the `gtag/js?id=AW-…` line as the source).
- **Fit scoring (F-038) runs hard rules first.** Confirmed signals become persona rules ("must be running ads", "must not have online booking") before any model call. Attributes (CR-127) already hold per-company facts and could hold signal values.

### 2.3 What to build (proposal, CR-141)

1. **A signal catalog in `@ce/core`.** Each signal has a code, label, description, kind (`presence` or `absence`), detector, and whether it may be quoted in an email. Start with the free ones that come from saved pages: Google Ads, Meta pixel, LinkedIn Insight, booking widget, live chat, tech stack (CMS, e-commerce), agency credit, hiring roles from public ATS feeds, careers page, blog last updated, AI crawlers blocked.
2. **The persona confirms signals.** Each persona lists the signals it uses and how: required, excluded, or boost. Nothing is collected for a signal no persona confirmed, as in Sellbird.
3. **Observations, not columns.** A `company_signals` table (workspace-scoped, append-only, with value, source page, snippet, `observed_at`, method `html` or `rendered`). Signal changes then become events (`company.signal_changed`) that a later campaign can trigger on. That's on Sellbird's roadmap, not built there.
4. **The rule for absence signals.** They may target and score but may never be claimed in an email unless a rendered page confirmed them, and even then only as a hedged question. This needs a line in REFERENCE.md's drafting rules.
5. **ATS feeds** (Greenhouse, Lever, Ashby, Workable public JSON) count as reading the company's own public pages. They respect robots and the existing page budget, so no new outside service is involved.
6. **Paid search signals stay out.** SERP rank and Maps rank need a paid SERP API. Leave them for a later opt-in adapter.

**Decisions needed:** whether ATS feeds count as "the company's own pages" under the allowed-services rule; the absence-signal rule; whether signals live in attributes or their own table.
**Risks:** false positives from tag managers that load ad tags conditionally; agencies credited in templates. Each detector needs a labelled set in `data/eval/synthetic/` like fit and angles have.

---

## 3. Lives inside the agent

### 3.1 What Sellbird does

- **A local MCP server** that `sellbird connect` adds to Claude Code, Claude desktop and Codex. Its tools read everything and draft, but can't approve, send, buy or resume. The agent gets its own limited key, every call is logged, and there's an off switch.
- **Three card tools** (`show_today`, `show_needs_you`, `show_campaign_report`) follow the [MCP Apps](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) extension (2026-01-26). Each names a `ui://sellbird/...` resource in `_meta.ui.resourceUri`, the resource is one HTML page of type `text/html;profile=mcp-app`, and the same facts also come back as text for hosts without cards (`sellbird/mcp_cards.py`).
- **The app in the side panel.** `dashboard_open` gives a one-use sign-in code, valid for two minutes, after the `#`, so the pane opens the dashboard already signed in. Pane sessions last 12 hours and can be signed out from the app.
- **Its limit:** it's local, so "ChatGPT and claude.ai in a browser connect from their own servers, so they can't reach Sellbird on your machine."

### 3.2 Where hosts stand (checked 18 December 2026)

- MCP Apps is an official MCP extension. Claude (web and desktop), ChatGPT, VS Code and Goose render it. UI runs in a sandboxed iframe, and the UI can call server tools through `app.callServerTool`, with consent controlled by the host ([MCP blog](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/)).
- In Claude, interactive connectors work on web, desktop, Cowork, iOS and Android. **The side panel and full-site views are rolling out on web and desktop.** Team and Enterprise owners can turn off the UI tool calls ([Claude help](https://support.claude.com/en/articles/13454812-using-interactive-connectors-in-claude)).
- A custom connector added by URL renders MCP Apps in Claude too ([Claude docs: MCP Apps quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)). Listing in the Connectors Directory with an "Interactive" badge needs a review against design, security and testing requirements.
- Claude Code renders no cards, only text.

**This is Zorli's advantage:** our MCP server is already remote with OAuth, so cards would reach claude.ai on the web and phone, and ChatGPT, which Sellbird can't.

### 3.3 What to build (proposal, CR-142)

1. **Four card tools**, all `read`, each with the same facts as text:
   - `show_needs_you`: drafts awaiting approval, first emails in review, threads needing a look, each with **Open**.
   - `show_review_item`: one researched first email with its cited sources, which is our strongest visual.
   - `show_campaign_report`: sent, replies by intent, meetings, what waits.
   - `show_thread`: a thread with its current draft.
2. **Cards show and link; they never approve or send** (AC-F049-3). Buttons open the screen the tool's `app_url` already names. Optionally, a card can call read tools again to refresh.
3. **The app in the side panel** needs a one-use sign-in link like Sellbird's: a short-lived code after `#`, swapped for a session, single use, and listed and revocable in settings. This touches BuildBase sign-in and needs a security review (CL-SEC). It's a separate, later step.
4. **Our own constraints:**
   - No outside CDN. The MCP Apps browser client must be bundled inline into each card's HTML at build time, so the card's CSP lists only our API origin.
   - Cards use the design system tokens and follow the host's light and dark mode.
   - `@modelcontextprotocol/ext-apps` is not in D-018. The server side is just `_meta` plus a resource, so it can be written by hand. Bundling the browser client is build time only.

**Open question to settle first:** whether BuildBase's agent stack (`defineAgentTool`, `apps/api/src/mcp/stack.ts`) lets a tool return `_meta` and lets the server register `ui://` resources (`resources/list`, `resources/read`). If not, it's a request to BuildBase or a change to how we serve `/mcp`.
**Decisions needed:** the D-018 question above; whether to aim for the Connectors Directory listing.

---

## 4. Breadth: inbound leads, texting, mentions, social, booking

### 4.1 What Sellbird has

- **Inbound leads:** form-notification emails parsed from a read inbox (`form_mail.py`, known form-tool senders, Reply-To, then "Question: answer" lines, with no model involved), plus `lead_add` from the agent. It says plainly that it "cannot host a form, a landing page or a booking page", because it isn't always on.
- **Texting:** the user's own Twilio account. A consent check in code with no off switch: a stored yes per channel, opt-outs, quiet hours from 21:00 to 08:00 on the recipient's clock, checked at send. Consent rows are append-only.
- **Mentions:** Hacker News (Algolia) and GDELT for free, Reddit and YouTube with the user's own free keys, and web search through Serper. It never posts.
- **Social:** five playbooks the agent drafts from. Every post waits for approval, and Sellbird itself posts nothing.
- **Booking:** a regex that spots "I've booked…" replies to stop follow-ups, plus the offer's booking link. No calendar webhooks.

### 4.2 Fit for Zorli, one by one

| Item | Fit | Why | Outside facts |
| --- | --- | --- | --- |
| **Inbound leads** | **Strong** | Zorli is always online with a public API, so it can do what Sellbird can't: a signed intake endpoint (`POST /v1/leads`, API key or HMAC) for form tools and Zapier-style hooks, plus parsing form-notification emails in mailboxes we already sync. Leads go into the same inbox, drafting and approval. | No new outside service is needed for the endpoint. Parsing form mail only touches outreach-labelled mail, so the privacy rule still holds |
| **Booking confirmation** | **Strong** | We already put a booking link in drafts (layer 10) and triage `meeting_request`. A webhook from the user's own Cal.com or Calendly marks a meeting booked, stops the company's sequences and counts it in results. | Calendly webhooks moved to the Free plan in November 2026 ([Calendly community](https://community.calendly.com/developer-faq-62/scheduling-api-post-invitees-and-webhooks-now-available-on-the-free-plan-6162)). Cal.com sends `BOOKING_CREATED` webhooks ([Cal.com](https://cal.com/docs/developing/guides/automation/webhooks)). The user's own scheduling account counts as "the user's own provider", which needs a line in the allowed-services rule |
| Texting | Weak | Cold texting needs prior consent under the TCPA. US A2P 10DLC registration is mandatory for any app sending SMS from 10-digit numbers, and the campaign must describe how people opted in ([Twilio](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc)). It would only serve consented inbound leads, and adds Twilio as an outside service. | Park. Revisit after inbound leads exist |
| Mentions | Weak | Reddit's data needs a contract for commercial use, and its commercial API is priced in the thousands a month, so the hosted plan can't use a free Reddit app. HN and GDELT are free but rarely where B2B buyers talk. Not about outreach. | Park |
| Social playbooks | Weak | Drafting posts is off our mission. LinkedIn automation is a PRD non-goal. | Park |

### 4.3 What to build (proposal, CR-143)

1. **Inbound leads:**
   - A `leads` source on contacts and threads.
   - A signed intake endpoint with an API key scope.
   - Form-mail recognition (known form senders and a workspace list) in inbound sync.
   - A first-answer draft through the normal approval path, and a `lead.created` event and webhook.
2. **Booking:**
   - A webhook receiver per workspace for Cal.com and Calendly, with signature checks.
   - On a booking: mark meeting booked on the contact and company, stop sequences company-wide, emit `meeting.booked`, and count it in results.
   - Also a narrow "I've booked" reply rule in triage, like Sellbird's.
3. **Texting, mentions and social:** not planned. Recorded here so the reasons aren't lost.

**Decisions needed:** add "the user's own scheduling tool" to the allowed services, with an opt-in adapter; whether inbound leads count as an epic of their own (the PRD is about cold outreach).

---

## Suggested order, if the owner approves

1. Signals (CR-141): the cheapest and most on-brand, building on pages we already store.
2. Cards in the agent (CR-142): first settle whether BuildBase's agent stack can carry `_meta` and resources.
3. Inbound leads and booking (CR-143).
4. Open places discovery (CR-140): first sample Overture coverage for the target categories, then build the monthly job. The `guess` status question in 1.4 (item 3) can be decided any time.

## Sources

- Sellbird: README, `docs/how-it-works.md`, `docs/signals-and-pipeline.md`, `docs/agent-app.md`, `docs/approval-and-sending.md`, `docs/inbound-leads.md`, `docs/texting.md`, `docs/mentions.md`, `docs/social.md`, `docs/events.md`, `sellbird/collectors/{discover,profile,people,ats}.py`, `sellbird/integrations/email_finder.py`, `sellbird/{signals,fit,site_facts,mcp_cards,booking}.py`.
- [OSM wiki: Overpass API usage policy](https://wiki.openstreetmap.org/wiki/Overpass_API)
- [Overture Maps: Places guide](https://docs.overturemaps.org/guides/places)
- [Foursquare: Evolving FSQ Open Source Places](https://foursquare.com/resources/blog/data/evolving-fsq-open-source-places/)
- [Cloudflare: TCP sockets (port 25 blocked)](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)
- [Cloudflare: R2 SQL](https://developers.cloudflare.com/r2-sql)
- [MCP blog: MCP Apps](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/)
- [Claude docs: Add an interactive UI to your MCP server](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
- [Claude help: Using interactive connectors](https://support.claude.com/en/articles/13454812-using-interactive-connectors-in-claude)
- [Twilio: A2P 10DLC](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc)
- [Calendly: webhooks on the Free plan](https://community.calendly.com/developer-faq-62/scheduling-api-post-invitees-and-webhooks-now-available-on-the-free-plan-6162)
- [Cal.com: webhooks](https://cal.com/docs/developing/guides/automation/webhooks)
- [Techloy: Reddit API pricing 2026](https://www.techloy.com/reddit-api-pricing-in-2026-complete-guide-for-developers-and-businesses/) (a sponsored article; only its price figures are used)
