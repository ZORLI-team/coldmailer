# Spike: BuildBase SDK 1.2 on Cloudflare Workers

Task T-004, 2026-11-15. Question: do the parts of `@buildbase/sdk` 1.2.0 the API Worker depends on (the server client, the hosted sign-in exchange and the MCP fetch adapter) run in workerd? Answer: yes, all three, with one gap in our own lint rules (CR-011) and one in the plan's service-session assumption (CR-009).

## What was built

All spike code is in `apps/api/src/spike/`, mounted by `apps/api/src/index.ts`. T-008, T-014 and T-063 replace it.

| Piece | Where | What it shows |
| --- | --- | --- |
| Worker | `apps/api/wrangler.jsonc`, `apps/api/src/index.ts` | A Hono app as the Worker's default export, `compatibility_date` 2026-11-01, `nodejs_compat` on. No bindings yet (T-008 adds them from `docs/infrastructure.md`). |
| Sign-in | `src/spike/sign-in.ts` | `POST /spike/auth/verify` swaps the hosted sign-in code for a BuildBase session, reads the profile with it, and sets an HttpOnly, Secure, SameSite=Lax cookie. |
| Server client | `src/spike/content.ts` | `createServerClient` from `@buildbase/sdk/server` reads a Collection with the org API token. |
| MCP | `src/spike/mcp.ts` | `createAgentStack` from `@buildbase/sdk/mcp` at `/spike/mcp`: one custom tool, `hello`, plus the read-only built-in `get_user_profile`; discovery documents under `/.well-known/*`. The endpoint is `agent.mcp.fetch(request)`, which is `createMcpHandler(...).fetch`. |
| Variables | `src/spike/env.ts` | Parsed with zod; when any is missing the spike answers 503 naming them, never their values. |

The variables the spike reads, by name only: `BUILDBASE_SERVER_URL`, `BUILDBASE_ORG_ID`, `BUILDBASE_CLIENT_ID`, `BUILDBASE_CLIENT_SECRET` (secret), `BUILDBASE_API_TOKEN` (secret), `AGENT_TOKEN_SECRET` (secret). Nothing is deployed, so a person sets none of them yet; T-014 and T-072 add the real ones to `docs/staging.md`.

## How it was proved

- **Workers tests** (`pnpm test:workers`, inside workerd through `@cloudflare/vitest-plugin`; one test checks `navigator.userAgent` is `Cloudflare-Workers`). The fake BuildBase from `@ce/testing` runs in the same isolate, and the tests route the global `fetch` to it, because the SDK's own clients use the global `fetch`. Any other outbound request fails the test. 13 tests in `src/spike/*.test.ts`.
- **`wrangler dev`** with the fakes from `pnpm --filter @ce/testing dev` and a throwaway `.dev.vars` of fake values: a sign-in through the fake hosted page, then `POST /spike/auth/verify` over HTTP answered 200 with the profile and the cookie.
- **Bundle**: `pnpm budget` builds the Worker with `wrangler deploy --dry-run`: 208 KB gzip of the 3072 KB budget, Hono, zod and the SDK's `/mcp` and `/server` entries included.

## What worked

- **Sign-in exchange.** `POST {serverUrl}/api/v1/auth/token` with `{ code, orgId, clientId, clientSecret }` answers `{ data: { sessionId } }`. A used or unknown code and a wrong client secret are refused. The profile read with `x-session-id` answers 401 once BuildBase revokes the session, which is the signal AC-F011-2 needs.
- **Cookies.** `hono/cookie` sets `HttpOnly; Secure; SameSite=Lax` in workerd as in Node.
- **Server client.** `createServerClient({ serverUrl, apiToken, cache: false })` reads Collections and surfaces BuildBase's 401 as an error with `status`.
- **MCP.** `tools/list` and `tools/call` work statelessly over one POST each, with no `initialize` first. Tokens from `mintAgentToken` (HS256, the person's session encrypted into `sid` with AES-256-GCM through Web Crypto) verify with the stack's `buildbaseAuth`; a token signed with another secret gets 401. Without a token the answer is 401 with `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/spike/mcp"`, and that document is served with `resource` equal to the endpoint URL.
- **The SDK's session client in workerd.** The built-in `get_user_profile` tool runs `BuildBase().withSession(sid).users.getProfile()` inside the agent stack; the fake saw the profile request with the granting person's session.
- **Node built-ins.** The SDK's root, `/mcp` and `/server` builds import no `node:` modules; `nodejs_compat` is on for the rest of the Worker (for example `postal-mime`), not for the SDK.

## Gaps and workarounds

1. **The root `@buildbase/sdk` entry is needed on the server, and lint forbids it in `apps/api`.** `BuildBase()` (`withSession`, profile, permissions, credits, notifications), `AuthApi` (hosted sign-in request, sign-out) and `verifyWebhookSignature` (T-015) live only in the root entry. `@buildbase/sdk/server` holds only the content client and server writes, and `/mcp` does not export the factory. `packages/config/eslint/graph.js` allows only `/server` and `/mcp` in `apps/api/src/platform/buildbase/` and `apps/api/src/spike/`. Workaround in the spike: the profile is read with `fetch` on the same route and header the SDK uses, and the SDK's client is exercised through the agent stack instead. **CR-011** asks to allow the root entry in the facade; T-014 and T-015 need it, and T-014's step 1 ("alone imports `@buildbase/sdk/server`") should name the root entry too.
2. **No SDK helper for the server-side code exchange.** SDK 1.2 has none, so T-014 ports the pinned hono example's `exchangeCode` as the spike does (raw `fetch`, zod-checked answer).
3. **Service sessions (CR-009).** SDK 1.2 documents no org-token-for-session exchange. What it does document: the org API token used directly on `/api/v1/server` routes (`createServerClient`), and `apiToken` on `BuildBase()` for a named person's billing (`users.subscription`, `users.usage`, `users.limits`, `entitlements` with `user`). The `withSession` JSDoc shows background jobs using a long-lived session id from configuration (`withSession(process.env.SERVICE_SESSION_ID)`), with no route that mints or renews one. So the fake's `POST /api/v1/auth/service-session` stays an unconfirmed assumption: a person needs BuildBase's answer before T-014 builds AC-F011-3 (CR-009 updated).
4. **The browser gets the session id.** The React provider's `auth.callbacks.getSession()` must return the session id to the browser, which then calls BuildBase directly. The HttpOnly cookie keeps it out of `document.cookie`, but `GET /v1/auth/session` (T-014) hands it to the app's JavaScript. T-014 and T-019 should treat that as designed by BuildBase, not as a leak to fix.
5. **Agent readiness is fetched from BuildBase.** Serving `/.well-known/oauth-protected-resource/...` makes the stack call `GET /api/v1/public/<orgId>/agent-readiness` on BuildBase (fail-soft; the fake answers 404 and the stack falls back to `<serverUrl>/org/<orgId>` as the authorization server). On Workers the default cache is per isolate; T-063 should pass `discovery.cache` backed by KV, and the fake needs that route for T-063's tests.
6. **Per-request construction.** A Worker sees its variables only inside a request, so the agent stack and clients are built per request (the SDK documents `createAgentStack` as cheap and stateless). The starter's in-memory rate limiter and `builtinScopeGraceStore` default do not carry across isolates; T-063 uses the rate limiting binding (AC-F049-4) and only read-only built-ins, so the grace store is not needed.

## What changed from the pinned 0.0.x examples

| Example | 0.0.x | 1.2.0 |
| --- | --- | --- |
| Hono (`examples@b851297`, `hono/`) | `@buildbase/sdk` ^0.0.70; `AuthApi`, `BuildBase` from the root entry; `exchangeCode` by `fetch` | Same names and routes; still no exchange helper. The profile carries `_id` (the example read `user.id`). Env read per request, as the example already did. |
| MCP starter (`c2ac8e8`, `src/lib/agent.ts`) | SDK 0.0.54; 42 built-ins listed; `process.env`; `randomUUID` from `node:crypto`; in-memory rate limit | 82 built-ins, `builtinTools: 'readonly'` by default; built-in writes carry scopes with a grace window; built-in results end with the untrusted-data note; MCP 2026-07-28 served next to 2025-11-25. On Workers: variables from `env` per request, `crypto.randomUUID()`, and the rate limiting binding instead of a `Map`. The starter's `/mcp` path matches F-049. |

## Recommendations for later tasks

- **T-008:** keep `compatibility_date` and `nodejs_compat`; add bindings; remove the spike mount from `src/index.ts` (it may edit `src/spike/**`).
- **T-014:** after CR-011, the facade in `src/platform/buildbase/` uses `BuildBase({ serverUrl, orgId })` and `withSession` per request, `AuthApi` for sign-out, and the spike's `exchangeCode`; cache the profile check for `SESSION_CACHE_SECONDS`; treat a 401 as signed out. Wait for CR-009 before the service session.
- **T-015:** `verifyWebhookSignature` is in the root entry, so it also depends on CR-011.
- **T-063:** port `spikeAgentStack` with `path: "/mcp"`, a KV `discovery.cache`, the rate limiting binding, and only read-only built-ins plus the outreach tools.
