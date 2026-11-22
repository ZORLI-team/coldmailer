# @ce/ui

Tokens, self-hosted fonts, Lucide icons and React components from the Cold Email System design system in `design/system/`. The only package that may import `lucide-react`.

- **May import:** Nothing internal.
- **Use it:** in the app's Tailwind entry, `@import "@ce/ui/styles.css";` (Tailwind CSS v4, tokens, fonts, the shadcn mapping and the design system's components). Components from `@ce/ui`, icons by meaning from `@ce/ui/icons` (`<Icon name="review" />`), theme and token helpers from `@ce/ui/tokens` (`applyTheme("dark")` sets `data-theme` on `<html>`). The development-only gallery is `@ce/ui/gallery`; import it lazily behind a dev check.
- **Generated files:** `src/tokens/tokens.css`, `src/tokens/values.gen.ts`, `src/styles/components.css` and `src/styles/shadcn-theme.css` come from `design/system/`. After the design system changes, run `pnpm --filter @ce/ui generate`; `pnpm test` fails while they are stale. Fonts are rebuilt with `scripts/subset-fonts.sh` (needs Python `fonttools` and `brotli`).
- **Commands:** `pnpm test` (unit, jsdom and axe), `pnpm test:e2e` (the gallery in Chromium: axe with colour contrast, 44px targets, focus rings, overlays, no outside requests, visual snapshots in both themes at 375 and 1280px; `UPDATE_SNAPSHOTS=1` rewrites the baselines in `e2e/snapshots/`), `pnpm gallery` (serve the gallery).
- **Licences:** `THIRD_PARTY_NOTICES.md`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
