# Branding and white-labelling

Everything that names or draws the product comes from two central places: the brand config in `packages/brand/` (the name, the wordmark, the description, the links, the machine name and the logo) and the design tokens in `design/system/tokens.json` (every colour, size and type style). To rebrand your instance, change those, rebuild and deploy; no screen, page or email template needs editing. Some names look like the brand but are identifiers: they must stay as they are (see the last section).

## 1. The brand config

Edit `packages/brand/src/config.ts`:

| Field           | What it changes                                                                                                                                                                                                                                                                                             | Today                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `name`          | The product's name everywhere people read it: the app's tab title, sign-in and setup pages, sign-out, the 503 page, the wordmark, the site's title, landing page and legal pages, the agent prompts (and the name the Connect an agent screen tells people to give the connector), system alerts, the OpenAPI title | `Zorli`                              |
| `mark`          | The superscript after the name in the wordmark; `""` for none                                                                                                                                                                                                                                               | `1`                                  |
| `tagline`       | The line under the wordmark in the site's footer                                                                                                                                                                                                                                                            | `Cold email that cites its sources.` |
| `description`   | The default description of the product                                                                                                                                                                                                                                                                   | One sentence                         |
| `slug`          | The name machines read: the MCP server's name, the research crawler's user agent (`<slug>-research`, which websites can name in robots.txt), export file names (`<slug>-export-<id>.zip`), the folder in the site's clone command. Lowercase letters, digits and hyphens                 | `zorli`                              |
| `repositoryUrl` | Where the in-app guide links and the setup wizard's self-hosting guide point; use your fork if you change the docs                                                                                                                                                                                          | The project's GitHub repository      |
| `docsBranch`    | The branch those links read                                                                                                                                                                                                                                                                                 | `main`                               |
| `siteUrl`       | The project site's public address (gives the site its canonical links; the `SITE_URL` build variable wins); `null` when it has none                                                                                                                                                                                                                       | `null`                               |

The values are checked: `pnpm test` and both builds stop with a message naming the field if one is empty, has a line break or an angle bracket, or is not the right kind of address.

In the app, messages never spell the product's name: they say `{product}`, which the app fills from the brand config in one place (`apps/app/src/messages/fill.ts`). If you translate or reword messages, keep `{product}` where the name goes.

## 2. The logo

`packages/brand/assets/icon.svg` is the only copy of the logo. The app and the site serve it at `/favicon.svg` and write it into each build, so replace that file (a square SVG; keep its `aria-label` in step with `name`). The outlined wordmark files in `design/system/assets/Logos/` are for print and social images; the app and the site draw the wordmark as text in the brand's name, so they follow the config without new artwork.

## 3. Colours, type and sizes

Every colour, size, radius and type style comes from `design/system/tokens.json`. Change a value there (colours have a light and a dark value), then regenerate the files @ce/ui builds from it:

```sh
pnpm --filter @ce/ui generate
```

This rewrites `packages/ui/src/tokens/tokens.css` (the CSS custom properties the app and the site load) and `packages/ui/src/tokens/values.gen.ts` (the same values for code: the unsubscribe page, the BuildBase sign-in theme and the contrast checks). Run `pnpm --filter @ce/ui test` afterwards: it fails when a text or control colour no longer meets WCAG contrast in either theme. Keep both themes.

The fonts are self-hosted in `packages/ui/fonts/` and named in `tokens.json` (`type.fonts` and `type.families`); swap the font files and their names together, and check their licences.

No screen sets its own colour or font: `pnpm verify` runs two checks: `packages/config/test/central-brand-theme.test.js` fails on a colour literal in the app, the site, the API or @ce/ui outside the generated tokens, and `packages/config/test/brand-names.test.js` on the product's name written out instead of read from the brand config.

## 4. Build and deploy

Commit the changes to your copy of the repository and deploy as for any upgrade ([upgrades.md](upgrades.md)). A rebrand needs no migration, no new secret and no console change. People see the new name on their next page load; emails already sent are unchanged.

If you fork the project under a new name for good, also add the old name to `FORMER_NAMES` in `packages/brand/src/identifiers.ts`. `pnpm --filter @ce/config test` then lists every line of the docs that still uses it. The docs are plain Markdown, so they read well on GitHub and do not read the config.

`name` is also in the committed OpenAPI document, so run `node apps/api/src/http/openapi/write-openapi.js` afterwards and commit the result.

## What must not change

These look like the brand but are identifiers. Changing them breaks a running instance, so they stay fixed whatever the config says. Some still carry `coldmailer`, the project's first name:

- **Key-derivation strings** in the API (`coldmailer:vault:…`, `coldmailer:data_key:…`, `coldmailer:unsubscribe-token:1`, `coldmailer:tracking-token:1`, `coldmailer:mcp-agent-token:1`). Stored secrets are encrypted with keys derived from them, and every unsubscribe and tracking link already sent is signed with them: a change makes stored provider tokens unreadable and every sent link fail.
- **Webhook headers** (`Zorli-Event-Id`, `Zorli-Event-Type`, `Zorli-Delivery-Id`, `Zorli-Timestamp`, `Zorli-Signature`). The systems receiving your webhooks check these names.
- **`coldmailer-setup-check`**, the probe code the setup wizard sends BuildBase.
- **Cloudflare resource and Worker names.** The default prefix (`zorli`, giving `zorli-api`, `zorli-app`, ...) is `DEFAULT_RESOURCE_PREFIX` in `packages/brand/src/identifiers.ts`. A new instance can choose its own prefix with `node scripts/setup-cloudflare.mjs --prefix <name>`; an existing one keeps its names, its database, its KV keys and its queues, because the script reads the prefix from the instance's `wrangler.self-host.jsonc`. Renaming them means creating new resources and moving the data, which these docs do not cover.
- **`MASTER_KEY`**, which never changes once set (see docs/deploy.md).

The project ships as Zorli (the owner's decision, D-014).
