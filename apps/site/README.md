# @ce/site

The project site: a static Astro and Starlight build with the landing page, the docs and the changelog. It uses @ce/ui's tokens, fonts and component classes, and loads nothing from another host.

The docs pages are read from the repository at build time (`src/lib/published-docs.ts` lists them): `docs/self-hosting/`, `docs/configuration.md`, `docs/DOMAINS.md`, `docs/operations/restore.md`, `docs/permissions.md` and `CHANGELOG.md`. Edit those files, not the site. `docs/legal/` (drafts awaiting a lawyer), `docs/plan/`, `docs/gates/` and `docs/spikes/` are never published; a link to them becomes plain text.

| Command (from the repository root)    | What it does                                                                                                                                                                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @ce/site watch`        | Serves the site at <http://localhost:4321> and rebuilds when a docs file changes (not part of `pnpm dev`). It leaves Astro's generated types in `apps/site/.astro/`, which `pnpm lint` would check, so run the build (which removes them) before `pnpm verify` |
| `pnpm --filter @ce/site build`        | Builds the static files to `apps/site/dist/`                                                                                                                                                                                                                   |
| `pnpm --filter @ce/site test`         | Builds, then checks the output: static files only, tokens and fonts, pages from docs/, no outside resources, no legal drafts, and every link (part of `pnpm verify`)                                                                                           |
| `pnpm --filter @ce/site check-links`  | Only the link checker, on an existing build                                                                                                                                                                                                                    |
| `pnpm --filter @ce/site test:browser` | Builds, then checks every page in Chromium: axe, 375 and 1280 px, light and dark, no outside requests (not in the root `pnpm test:e2e`, whose suites a test fixes to app, ui and client)                                                                       |
| `pnpm --filter @ce/site screenshots`  | Builds and saves each page, light and dark at 375 and 1280 px, to `docs/screenshots/site/`                                                                                                                                                                     |

The theme follows the visitor's system setting, or the one they pick in the docs header (kept in the browser as `starlight-theme`).
