# Launch review: security and performance

T-069, 2026-11-20. Walks CL-SEC and CL-PERF across the codebase before gate G3 (T-070), with the five steps of the task. Findings fixed in this pass are marked **fixed**; the rest are recorded with who should act. Everything was checked locally against the fakes and the Workers simulator; nothing reached Cloudflare, staging or a real mail server.

## Summary

| Area | Result |
| --- | --- |
| Dependency audit | No known vulnerability in production dependencies; two moderate advisories in development-only tools. |
| Licences | Nothing copyleft ships in a Worker. LGPL `libvips` is a build-time dependency of the project site only. |
| Bundles | API Worker 1126 of 3072 KB gzip; app initial JavaScript 245 of 250 KB gzip (5 KB of headroom). |
| Latency | Inbox list p95 12 ms (median 10 ms) on 2,400 seeded threads, against 300 ms (local simulator). |
| SMTP and IMAP clients | TLS rules hold; quadratic buffering of large answers **fixed**; no hard cap on a server's line or literal size (low, recorded). |
| MASTER_KEY and unsubscribe links | Decided: MASTER_KEY never changes once set, stated in docs/deploy.md. |
| Fixed in this pass | Export zip lifetime (CR-095), app framing and sniffing headers, IMAP buffering, "1 attempts". |
| Recorded, not fixed | Export built in memory (CR-094), webhook delivery log retention (CR-090), removed tracking domains (CR-089), MCP CORS (CR-092), signals.json networks (CR-088), no repository-wide secret scan or egress test, public link endpoints without rate limits. |

## 1. Dependency audit and licences

`pnpm audit` (2026-11-20, 892 packages):

- Production dependencies (`pnpm audit --prod`): no known vulnerabilities.
- Development only, both moderate, neither reaches a Worker or the browser bundle:
  - `esbuild` 0.18 under `drizzle-kit` (`@esbuild-kit/core-utils`): its dev server answers any website. We never start that server; drizzle-kit only generates migrations. Clears when drizzle-kit drops `@esbuild-kit`.
  - `minimatch` 9 under `typescript-eslint`: a crafted glob can be slow. Only our own lint globs reach it.

`pnpm licenses list --prod`: MIT (391 packages), Apache-2.0, ISC, BSD-2/3-Clause, BlueOak-1.0.0, 0BSD, MIT-0 (`postal-mime`), Unlicense (`isbot`), CC0-1.0 (`mdn-data`), CC-BY-4.0 (`caniuse-lite`, data only), MPL-2.0 (`lightningcss`, build only) and LGPL-3.0-or-later (`@img/sharp-libvips-*`, the native image library Astro uses to build the project site; it is not bundled into any Worker or the app). No GPL or AGPL. The runtime dependencies match D-018's list (checked by `packages/config/test/dependencies.test.js`), and the fonts and icons come from the commits in docs/SOURCES.md.

## 2. Bundles and latency (CL-PERF)

- **CL-PERF-01 pass.** `pnpm budget`: API Worker bundle 1126 KB of API_BUNDLE_MAX_KB (3072) gzip; app initial JavaScript 245 KB of APP_INITIAL_JS_MAX_KB (250) gzip. The app has 5 KB left: the next screen that adds to the initial chunk should be lazy-loaded, as most routes already are.
- **CL-PERF-02 pass.** `apps/api/src/features/inbox/perf.test.ts` (in `pnpm verify`): a page of the inbox list over 2,400 threads in 8 mailboxes, 30 runs, p95 12 ms and median 10 ms in the local Workers simulator, against INBOX_LIST_P95_MS (300). The same test checks that the hot queries use their indexes. Real D1 adds network time; the gate's staging demo is the place to watch it.
- **IMAP reads (fixed).** `MailConnection` grew its buffer by copying all unread bytes for every chunk the socket delivered, so reading a FETCH answer of n bytes in chunks cost O(n²): a 2 MB literal in 1 KB chunks took about 1.1 s, four times that at 4 MB, and a batch of large messages could exhaust a Worker's CPU limit. It now keeps one buffer that doubles when full and remembers how far it has searched for a line end: the 2 MB read now takes about 26 ms (`connection.test.ts` reads 4 MB under a 1 s bound).
- **Workspace export memory (recorded, CR-094).** The export reads every table into memory, joins it and zips it in one buffer, so peak memory is a few times the export's size. A workspace with tens of thousands of messages and tracking events could pass the Worker's 128 MB limit; the job would then fail and be retried until the event is dead-lettered, and the export stays `pending`. The zip format limits (`data_rights.export_too_large`) are checked but come much later. Follow-up: write the zip to R2 in parts (multipart upload, one table at a time), or refuse an export above a stated size with a clear error.

## 3. CL-SEC walk

- **CL-SEC-01 pass.** `apps/api/src/http/registry.test.ts` checks that every route declares a permission or is explicitly public, the guards' tests (`http/routes/auth/guards.test.ts`) check sessions, workspace permissions and instance roles, and each sensitive feature's tests check its recent sign-in (for example `features/data-rights/export.test.ts` for exports and deletion). Public routes are only the setup gate, webhooks (each verified), OAuth callbacks, the unsubscribe page and tracking links (each signed) and the MCP endpoints (token-checked and rate-limited).
- **CL-SEC-02 pass, with a gap.** Secrets live in the vault (AES-256-GCM data keys wrapped by MASTER_KEY); the logger masks secret-looking values (`packages/core/src/logger`, `masking`). A search of every tracked file for API keys, tokens, private keys, Slack webhooks and JWTs found only fake values in tests and fixtures, and no `.dev.vars`, `.env` or key file is tracked. Gap: there is no automated secret scan in `pnpm verify`; today it is review only (follow-up below).
- **CL-SEC-03 pass.** BuildBase webhooks (HMAC, constant-time, replay window), Gmail push (Google-signed token checked before the body is read, replays by message id), Microsoft Graph (clientState compared by hash in constant time) and the setup code (100 random bits, compared in constant time) are each covered by integration tests that reject bad signatures and replays.
- **CL-SEC-04 pass.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` anywhere in the app or API; React escapes everything rendered. Prospect pages are fetched with `redirect: "manual"`, only over public https, and reach models as quoted data; model output is parsed against schemas and never executed. The unsubscribe page sends a strict CSP. **Fixed:** the app's own pages had no framing or sniffing headers, so another site could frame the app and trick a signed-in person into clicking approve or send. `apps/app/public/_headers` now sends `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` on every static file and the single-page-app fallback (checked in `apps/app/e2e/app.e2e.ts`). A full script CSP for the app is a follow-up: it needs the API and BuildBase origins at run time.
- **CL-SEC-05 pass.** Personal mail outside outreach is filtered before storage (`features/inbound/filter.test.ts`), and private mailboxes follow the visibility rules in the inbox, search and drafting (`inbox/routes.test.ts`, `inbox/search.test.ts`, `drafting/context.test.ts`). **Fixed:** workspace export zips, which hold every row of a workspace, stayed in R2 for ever (CR-095). They are now deleted EXPORT_RETENTION_DAYS (7) after they are written by the `export_retention` step of the every-minute Cron Trigger, which runs at the top of each hour, lists `exports/` and clears the export row's object key (`features/data-rights/retention.test.ts`). The privacy policy draft and the DPA outline now state the 7 days.
- **CL-SEC-06 pass, with a gap.** Every outside host in the code is on AGENTS.md's list: Cloudflare (API, DNS over HTTPS, AI Gateway), BuildBase, Google, Microsoft, and the optional keyed adapters (Exa, Hunter, ZeroBounce, Slack, HubSpot), plus the hosts a person names (their mail servers, their webhook endpoints, their prospects' public pages). Every adapter fetch uses `redirect: "manual"`; webhook endpoints must be https with a hostname (no IP literal, no user info). Gap: there is no automated egress allowlist test across the codebase; the persona agent has its own (`read-pages.test.ts`). Follow-up below.

Other observations:

- **Public signed links have no rate limit.** `/u/{token}`, `/o/{token}` and `/c/{token}` need a valid signature, so they cannot be guessed, but anyone holding one email can replay its open or click link to inflate counts. The tracking labeller already marks machine traffic; a per-token limit is a possible follow-up, not a launch blocker.
- **Webhook delivery log retention (CR-090).** `webhook_deliveries` rows are never deleted. They hold event ids, outcomes and the endpoint's status code, not message text. Follow-up: a WEBHOOK_DELIVERY_RETENTION_DAYS constant and a purge like the tracking retention job.
- **Removed tracking domains (CR-089).** Unsubscribe links already sent through a removed tracking domain stop resolving once Cloudflare drops the hostname. Recipients can still reply or use the mailto. Follow-up for the product owner: warn on the tracking domains screen before removal, or keep serving removed hostnames' `/u/` until their emails age out.
- **MCP from browsers (CR-092).** The API's CORS answers only the app's origins, so a browser-based MCP client cannot preflight `/mcp`. Desktop and server clients are unaffected. Noted only.
- **signals.json networks (CR-088).** The ASNs used to label scanner traffic were written from public knowledge and not checked against a current registry. A person should verify them before tracking labels are relied on.
- **Developers screen (fixed).** A single delivery attempt read "1 attempts"; it now reads "1 attempt".

## 4. SMTP and IMAP clients (D-025, CR-044)

Reviewed `packages/adapters/src/mail/smtp-imap/` (`connection.ts`, `smtp/session.ts`, `imap/session.ts`, `imap/syntax.ts`, `imap/mailbox.ts`, `adapter.ts`).

- **TLS on 465 and 993: pass.** The socket type cannot ask for plaintext (`secureTransport` is `on` or `starttls`); IMAP refuses any security but `tls` before connecting. Workers' TLS checks the server certificate and hostname.
- **STARTTLS on 587: pass.** The client reads the greeting, says EHLO, and refuses with `mail.insecure_transport` unless STARTTLS is offered; it upgrades before AUTH, and drops every byte the server sent before the upgrade (a server, or someone in the path, cannot inject answers that are read after TLS; covered by a new test). Credentials are only ever sent after TLS. The EHLO answer before TLS is untrusted but only decides whether STARTTLS is offered, and a downgrade attempt fails closed.
- **Commands and parsing: pass.** Addresses reach `MAIL FROM` and `RCPT TO` only after `z.email()` validation (no CR, LF or spaces), so no SMTP command can be injected; the message is dot-stuffed. IMAP strings are quoted only when printable ASCII, otherwise sent as literals, so a password or folder name with CR or LF cannot break a command. Replies are parsed strictly (an unreadable line is `mail.bad_response`); IMAP literals are read by their stated byte count and tokenized without evaluation.
- **Timeouts: pass.** Connect, every read and every write race MAIL_SERVER_TIMEOUT_SECONDS; a late server is `mail.unavailable` and the socket is closed.
- **Error mapping: pass.** 421 and 4xx `mail.unavailable`, 450 and 4.7.x `mail.rate_limited`, refused sign-in `mail.unauthorized`, 5xx `mail.rejected`; IMAP `[AUTHENTICATIONFAILED]`, `[LIMIT]`, `[THROTTLED]`, `[OVERQUOTA]`, `[UNAVAILABLE]` and BYE likewise. Errors carry the stage and code, never what was written to the wire.
- **Buffering: fixed** (see section 2).
- **Size limits: low, recorded.** Nothing caps a line's length or a literal's stated size, so a hostile or broken server that the user configured could make the Worker buffer until it runs out of memory (the per-read timeout does not stop a server that keeps sending). The risk is limited to the user's own server, over TLS, and ends that one run. Follow-up: a MAIL_SERVER_ANSWER_MAX_BYTES cap answered with `mail.bad_response`.

## 5. MASTER_KEY and unsubscribe links (CR-048)

Decision: MASTER_KEY never rotates once set. docs/deploy.md now says so, and why: it wraps every stored secret's data key, and keys derived from it sign every `/u/{token}` unsubscribe link and `List-Unsubscribe` header, every open and click link, and agent tokens. The tokens carry no key version, so a new MASTER_KEY would break unsubscribe links already sent, which must keep working. Adding a key version to tokens (and a vault re-wrap) is a code change across the suppression, tracking and vault code, left for after launch; a leaked key is an incident for a person to decide on.

## Follow-ups

| Follow-up | For |
| --- | --- |
| Stream the workspace export to R2 in parts, or refuse above a stated size (CR-094) | a later task |
| Retention for `webhook_deliveries` (CR-090) | a later task |
| Warn before removing a tracking domain, or keep its `/u/` links working (CR-089) | product owner |
| Verify the ASNs in `signals.json` against a current registry (CR-088) | a person |
| Secret scan and egress allowlist tests in `pnpm verify` (CL-SEC-02, CL-SEC-06 "auto") | a later task |
| Cap the size of an SMTP or IMAP server's answer | a later task |
| A full script CSP for the app; security headers on the project site | a later task |
| Key versions in signed tokens, so MASTER_KEY can rotate (CR-048) | after launch |
| Lazy-load the next screen that would grow the app's initial JavaScript past 250 KB | the next UI task |
