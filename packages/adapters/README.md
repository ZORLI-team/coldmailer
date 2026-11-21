# @ce/adapters

Mail, discovery, finder, verifier, model and integration adapters. The only place provider SDKs or HTTP APIs are called.

- **May import:** `@ce/core`; `@ce/testing` in contract tests only.
- **Next:** T-024 adds the adapter registry and the mailbox contract suite.
- **Commands:** `pnpm test`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
