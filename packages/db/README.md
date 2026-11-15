# @ce/db

Drizzle schema, migrations and the workspace-scoped repository for D1 (decision D-006). The only package that may import `drizzle-orm`.

- **May import:** `@ce/core`.
- **Next:** T-006 adds the base tables, `db.forWorkspace(id)` and migration 0001.
- **Commands:** `pnpm test`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
