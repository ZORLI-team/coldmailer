# Web app

The Vite and React single-page app, built to static files and served by Workers static assets (decision D-003). It reads `/config.json` at startup, so one build works for every deployment.

- **May import:** `@ce/ui`, `@ce/client`, `@buildbase/sdk/react`; from `@ce/core` only types and `@ce/core/constants`.
- **Next:** T-019 builds the app shell from the pinned BuildBase admin-dashboard example.
- **Commands:** `pnpm verify` (the whole workspace check). `dev`, `build` and `deploy` arrive with T-019.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
