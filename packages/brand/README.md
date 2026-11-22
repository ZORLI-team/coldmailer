# @ce/brand

The brand every app reads (CR-120): the product's name, the wordmark's mark, the tagline and description, the repository and docs links, the machine name (slug) and the logo.

- **Rebrand:** edit `src/config.ts` and swap `assets/icon.svg`. The values are checked when they load, so a mistake fails `pnpm test` and the build. The whole walk-through, colours and type included, is `docs/self-hosting/branding.md`.
- **Fixed identifiers:** `src/identifiers.ts` holds names that look like the brand but must never follow it (the default Cloudflare resource prefix); the key-derivation strings and webhook headers stay beside their code.
- **Build helpers:** `@ce/brand/build` gives the app a Vite plugin and the site an Astro integration that serve the logo at `/favicon.svg` and write it into each build, and fill `%BRAND_NAME%` in the app's `index.html`.
- **May import:** nothing internal. The app, the API, the site, `@ce/ui`, `@ce/adapters` and the root scripts import it.
- **Commands:** `pnpm test`.
