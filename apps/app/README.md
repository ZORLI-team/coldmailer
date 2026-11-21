# Web app

The Vite and React single-page app, built to static files and served by Workers static assets in single-page-app mode (decision D-003). It reads `/config.json` at startup (the API's address, from the App Worker's `API_BASE_URL` variable), then the API's own `/config.json` (BuildBase's public details), so one build works for every deployment.

- **May import:** `@ce/ui`, `@ce/client`, `@buildbase/sdk/react`; from `@ce/core` only types and `@ce/core/constants`.
- **Layout:** `src/routes/` (TanStack Router file routes; each screen keeps `components/` beside it, which the router ignores), `src/config/nav.ts` (the navigation registry), `src/messages/en.json` (every string), `src/components/` (shell, start-up, dialogs, error pages), `src/lib/` (config, session, route guard, theme), `worker/` (the App Worker, which only answers `/config.json`).
- **Commands:** `pnpm dev` (Vite on port 5173; `API_BASE_URL` defaults to `http://localhost:8787`), `pnpm build` (static files in `dist/`), `pnpm preview` (the built app under `wrangler dev`), `pnpm test` (jsdom, 80% line floor), `pnpm test:e2e` (Chromium against the API Worker under `wrangler dev` and the fake BuildBase: setup, sign-in, workspace switch, deep links, axe in both themes; `E2E_SCREENSHOTS=<folder>` keeps screenshots), `pnpm run deploy`, `pnpm verify` (the whole workspace check).
- **Licences:** `THIRD_PARTY_NOTICES.md`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
