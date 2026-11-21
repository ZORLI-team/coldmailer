# API Worker

One Hono Worker on Cloudflare: the REST API, sign-in handlers, webhooks, tracking hosts, MCP, queue consumers, Workflows, Durable Objects and cron (decision D-004).

- **May import:** `@ce/core`, `@ce/db`, `@ce/adapters`; `@buildbase/sdk` (root entry), `@buildbase/sdk/server` and `@buildbase/sdk/mcp` only inside `src/platform/buildbase/`; never `@buildbase/sdk/react`.
- **Next:** T-004 adds `wrangler.jsonc` and the first code. Until then `dev`, `build` and `test:workers` report that they are skipped.
- **Commands:** `pnpm dev` (local Worker), `pnpm build` (bundle into `dist/`), `pnpm test:workers` (tests inside workerd, configured in `vitest.workers.config.ts`), `pnpm run deploy`, `pnpm verify` (the whole workspace check).

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
