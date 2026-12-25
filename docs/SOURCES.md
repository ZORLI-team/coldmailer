# Pinned sources

Tasks that start from outside code use exactly these versions. To move to a newer version, file a change request; never pull `main`.

## BuildBase

| What | Pinned to | Used by |
| --- | --- | --- |
| `@buildbase/sdk` | `1.2.0` (npm, released 2026-11-05). Use `~1.2.0` in package.json. Read `node_modules/@buildbase/sdk/AGENTS.md` and `docs/` | Every task touching sign-in, workspaces, billing, notifications, collections or MCP |
| Vite admin-dashboard example (app base) | `github.com/buildbase-app/examples` at commit `b851297866eb8d26a4df2a3a8471309d52c187e9` (2026-09-25), folder `admin-dashboard/` | T-019 |
| Hono on Workers example (API sign-in pattern) | Same commit, folder `hono/` | T-004, T-014 |
| Agent MCP starter (MCP and agent sign-in) | `github.com/buildbase-app/nextjs-agent-mcp-starter` at commit `c2ac8e809ad65506df112ff278d4d916a4dc132f` (2026-07-10), `src/lib/agent.ts` and `src/app/**/route.ts` | T-004, T-063 |
| Next.js starter (reference patterns only, not copied wholesale) | `github.com/buildbase-app/nextjs-starter` at commit `4fdced3ca0112b2d591667c0bf076ca25966d8dd` (2026-10-04): webhook handling, data export and delete, pricing, credit store, notification preferences | T-015, T-019, T-064, T-065 |

The examples were written against SDK `0.0.x`. Port their patterns to `1.2.0` using the SDK's own AGENTS.md; where the two disagree, the SDK docs win. T-004 records what changed in `docs/spikes/sdk-on-workers.md`.

Fetch a pinned file with:

```bash
curl -L "https://raw.githubusercontent.com/buildbase-app/examples/b851297866eb8d26a4df2a3a8471309d52c187e9/admin-dashboard/package.json"
```

or the whole folder with `git clone https://github.com/buildbase-app/examples.git && git -C examples checkout b851297866eb8d26a4df2a3a8471309d52c187e9`.

Keep each example's MIT licence notice in a `THIRD_PARTY_NOTICES.md` beside the copied code.

## Fonts (self-hosted, SIL Open Font License)

From `github.com/google/fonts` at commit `8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5`:

| Family | File | Licence |
| --- | --- | --- |
| Hanken Grotesk | `ofl/hankengrotesk/HankenGrotesk[wght].ttf` | `ofl/hankengrotesk/OFL.txt` |
| Newsreader | `ofl/newsreader/Newsreader[opsz,wght].ttf` | `ofl/newsreader/OFL.txt` |

Raw URL pattern (brackets URL-encoded): `https://raw.githubusercontent.com/google/fonts/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/hankengrotesk/HankenGrotesk%5Bwght%5D.ttf`.

T-017 converts each variable font to woff2 with dev-only tooling (for example `fonttools` with `brotli`), subsets to Latin and Latin Extended, commits the woff2 files and both `OFL.txt` files to `packages/ui/fonts/`, and never loads fonts from any outside host.

## Icons

Lucide `1.64.0` (ISC): `lucide-react@1.64.0` in the app, the same SVGs inline elsewhere. The 38 icons the product uses, one per meaning, are listed in `design/system/components/Icons/README.md`; the licence is in `design/system/assets/Licences/LICENSE-Lucide.txt`.

## UI components

shadcn/ui components (Radix primitives, Tailwind CSS v4) come from the pinned admin-dashboard above and are restyled with `design/system/assets/Code/shadcn-theme.css` (decision D-023).

## Design

The design system in `design/system/` is a copy of the Cold Email System design system at version 3.1 (2026-11-15), including logos, fonts, icons and the shadcn mapping; `design/screens/` holds the canvas screens as of 2026-11-05. They are the source for `packages/ui`.

## Company list

`scripts/company-directory.mjs` makes the list Find companies searches (CR-195) from Overture Maps Places and, when the operator gives it, People Data Labs' free company list (CR-198). The data is not in this repository; each instance's operator downloads it.

| Data in Overture Places from | Licence |
| --- | --- |
| Meta, Microsoft, PinMeTo, Krick, RenderSEO, DAC, BrightQuery, Birdeye, Uberall, OpenTravel Alliance | CDLA Permissive 2.0 |
| Foursquare (Copyright 2024 Foursquare Labs, Inc. All rights reserved.) | Apache 2.0 |
| AllThePlaces | CC0 1.0 |

Overture's own page is the current list: https://docs.overturemaps.org/attribution. The script changes the data: it keeps a few columns, one row for each website in a country, and leaves out what docs/self-hosting/company-list.md names. The app credits "Overture Maps Foundation, overturemaps.org" under the search.

People Data Labs' [free company list](https://docs.peopledatalabs.com/docs/free-company-dataset) is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its download form also asks for their Acceptable Data Use Policy to be accepted, so the operator downloads it, never the script. The script changes the data: it keeps the name, website, industry, size and place, one row for each website, gives the words of names and towns a capital, and joins it to Overture's by website. The app credits "People Data Labs, peopledatalabs.com (CC BY 4.0)" beside Overture when their data is in the list.
