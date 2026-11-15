# @ce/testing

Fakes (BuildBase, Gmail, Graph, SMTP, IMAP, models), fixtures and seed helpers. Development only: tests, fixtures and scripts may import it; shipped code may not.

- **May import:** `@ce/core`, `@ce/db`, and `@buildbase/sdk` (to prove the fakes against the real SDK).
- **Commands:** `pnpm test`; `pnpm dev` serves the fakes on local ports (the root `pnpm dev` starts it with the apps).

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.

## What is here

| Module | Import | What |
| --- | --- | --- |
| Fake BuildBase | `@ce/testing` or `@ce/testing/buildbase` | `createFakeBuildBase()`: an in-memory Hono app answering the routes `@buildbase/sdk` 1.2 calls: hosted sign-in (`POST /api/v1/auth/request`, `GET /sign-in`), the code exchange (`POST /api/v1/auth/token`), profile and sign-out, workspaces, members and org settings (which the SDK's `permissions.check` and `resolve` read), notifications, credits (balance, reserve, settle, release, expiry), Collections for the server content client, and a webhook signer the SDK's `verifyWebhookSignature` accepts. |
| Fake models | `@ce/testing` or `@ce/testing/models` | `createFakeModelServer()`: OpenAI-compatible chat completions and embeddings (also on AI Gateway's `/compat/` paths), scripted replies and failures, recorded calls, deterministic embeddings. |
| Seed | `@ce/testing/seed` | `seedWorkspace()` (owner as admin, members by role, custom permissions), `seedDemo()` (the data `pnpm dev` starts with). |
| Clock | `@ce/testing/clock` | `FakeClock` for deterministic times; pass it to the fakes. |
| Fixtures | `@ce/testing/fixtures` | The fake org id, client id and secret, org API token and webhook secret. None is a real credential. |
| Serve | `@ce/testing/serve` | `serveFakes()`: both fakes on local ports (Node only). |
| Workers test config | `@ce/testing/vitest` | `workersTestConfig()`: the shared `@cloudflare/vitest-plugin` config for Workers integration tests. |

Use in-process: pass `fake.fetch` as the SDK's `fetch` option, with `serverUrl: fake.baseUrl`. The fakes use only Hono, zod and Web Crypto, so they also run inside workerd.

## `pnpm dev`

Serves the fake BuildBase on `http://127.0.0.1:8790` and the fake models on `http://127.0.0.1:8791`. Set `FAKE_BUILDBASE_PORT` or `FAKE_MODELS_PORT` to change a port (`0` picks a free one). The hosted sign-in page signs in the first demo person at once; add `&user=<email>` to its link to pick another (`founder@example.com`, `admin@example.com`, `reviewer@example.com`).

## Assumptions to confirm (T-004)

- **Service sessions.** The plan's "org-token exchange" (AC-F011-3, AC-F009-2) is not a route the SDK 1.2 documents. The fake answers `POST /api/v1/auth/service-session` with `Authorization: Bearer <orgId>:<secret>` and returns `{ success, data: { sessionId, expiresAt } }`; a service session reaches every workspace and expires after `FAKE_SERVICE_SESSION_SECONDS`. T-004 confirms or replaces this route (CR-009).
