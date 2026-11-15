# @ce/testing

Fakes (BuildBase, Gmail, Graph, SMTP, IMAP, models), fixtures and seed helpers. Development only: tests, fixtures and scripts may import it; shipped code may not.

- **May import:** `@ce/core`, `@ce/db`.
- **Next:** T-003 adds the fake BuildBase and model servers.
- **Commands:** `pnpm test`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
