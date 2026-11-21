# @ce/db

Drizzle schema, migrations and the workspace-scoped repository for D1 (decision D-006). The only package that may import `drizzle-orm`.

- **May import:** `@ce/core`.
- **Use:** `const db = createDatabase(env.DB)`, then `db.forWorkspace(id)` (or `db.forInstance()` for instance-wide rows) for `select`, `insert`, `update` and `delete` helpers that always filter by workspace. `scoped.unitOfWork()` collects state changes and `emit(event)` outbox rows, and `commit()` runs them as one D1 batch. Filters use the operators exported here (`eq`, `and`, ...); the raw Drizzle client is never exported.
- **Schema:** one file per feature in `src/schema/`, registered in `src/schema/index.ts`.
- **Migrations:** `pnpm --filter @ce/db db:generate` writes the next numbered file in `migrations/` with drizzle-kit and locks it in `migrations/locks/`. Applied migrations are never edited: the guard test fails `pnpm verify` if a locked migration changes.
- **Commands:** `pnpm test` (unit, with coverage), `pnpm test:workers` (local D1 in workerd).

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
