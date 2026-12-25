# @ce/site

The project site: one landing page and the legal pages, built by Astro to static files. It uses @ce/ui's tokens, fonts and component classes, and loads nothing from another host. The docs and the changelog are read on GitHub.

The legal pages are read from `docs/legal/` at build time (`src/lib/legal.ts` lists them). Edit those files, not the site. The guardrails table takes its numbers from `docs/plan/CONSTANTS.md`.

| Command (from the repository root)    | What it does                                                                                                                                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @ce/site watch`        | Serves the site at <http://localhost:4321> and rebuilds on a change (not part of `pnpm dev`). It leaves Astro's generated types in `apps/site/.astro/`, which `pnpm lint` would check, so run the build (which removes them) before `pnpm verify` |
| `pnpm --filter @ce/site build`        | Builds the static files to `apps/site/dist/`                                                                                                                                                                                                   |
| `pnpm --filter @ce/site check-ready`  | Fails when the build in `dist/` lacks a detail the pages need; Cloudflare runs it after each build                                                                                                                                              |
| `pnpm --filter @ce/site test`         | Builds, then checks the output: static files only, tokens and fonts, the legal pages, no outside resources and every link (part of `pnpm verify`)                                                                                              |
| `pnpm --filter @ce/site check-links`  | Only the link checker, on an existing build                                                                                                                                                                                                    |
| `pnpm --filter @ce/site test:browser` | Builds, then checks every page in Chromium: axe, 375 and 1280 px, light and dark, no outside requests (not in the root `pnpm test:e2e`, whose suites a test fixes to app, ui and client)                                                       |
| `pnpm --filter @ce/site screenshots`  | Builds and saves each page, light and dark at 375 and 1280 px, to `docs/screenshots/site/`                                                                                                                                                     |

The app's address and the company details on the legal pages are build variables: [docs/deploy.md](../../docs/deploy.md), "The site". A build without them works and shows what is missing. The theme follows the visitor's system setting.
