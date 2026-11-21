# @ce/core

Domain logic, constants, errors, ids, the event catalog, zod schemas and the adapter interfaces.

- **May import:** Nothing internal. Every subpath export is a folder with an `index.ts`: `@ce/core/constants` is `src/constants/index.ts`.
- **Next:** T-005 adds the constants, errors, ids and logger (the logger lives in `src/logger/`, the one place allowed to write to the console); T-007 adds the event catalog.
- **Commands:** `pnpm test` (unit tests; `pnpm test --coverage` enforces 90% line coverage, CL-TEST-04).

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
