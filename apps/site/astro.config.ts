/**
 * The project site: a static Astro build (AC-F054-1) of one landing page and
 * the legal pages from docs/legal/ (AC-F054-2). No outside scripts, fonts or
 * analytics (AC-F054-3): fonts and styles come from @ce/ui.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "@ce/brand";
import { brandAstro } from "@ce/brand/build";
import { defineConfig } from "astro/config";
import { address } from "./src/lib/details.ts";

/** @ce/ui's src/ folder, found from one of its exported files. */
const UI_SRC = join(
  dirname(fileURLToPath(import.meta.resolve("@ce/ui/fonts/HankenGrotesk-Variable.woff2"))),
  "..",
  "src",
);
/** The repository's docs/ folder: policy numbers and the app screenshot. */
const DOCS_DIR = fileURLToPath(new URL("../../docs", import.meta.url));

const site = address("SITE_URL") ?? BRAND.siteUrl;

export default defineConfig({
  output: "static",
  ...(site === null ? {} : { site }),
  trailingSlash: "always",
  markdown: { syntaxHighlight: false },
  vite: { resolve: { alias: { "ce-ui-src": UI_SRC, "repo-docs": DOCS_DIR } } },
  integrations: [brandAstro()],
});
