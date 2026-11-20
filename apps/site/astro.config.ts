/**
 * The project site: a static Astro build (AC-F054-1) with Starlight for the
 * docs, which are read from the repository's docs/ folder (AC-F054-2). No
 * outside scripts, fonts or analytics (AC-F054-3): fonts and styles come from
 * @ce/ui, syntax highlighting and Expressive Code (inline theme colours) are
 * off, and nothing is loaded from another host.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { DOC_GROUPS, DOCS_HOME_SLUG, PUBLISHED_DOCS } from "./src/lib/published-docs.ts";

/** @ce/ui's src/ folder, found from one of its exported files. */
const UI_SRC = join(
  dirname(fileURLToPath(import.meta.resolve("@ce/ui/fonts/HankenGrotesk-Variable.woff2"))),
  "..",
  "src",
);
/** The repository's docs/ folder, for the app screenshots the landing page shows. */
const DOCS_DIR = fileURLToPath(new URL("../../docs", import.meta.url));

const sidebar = DOC_GROUPS.map((group) => ({
  label: group,
  items:
    group === "Start here"
      ? [DOCS_HOME_SLUG]
      : PUBLISHED_DOCS.filter((doc) => doc.group === group).map((doc) => doc.slug),
}));

export default defineConfig({
  output: "static",
  trailingSlash: "always",
  markdown: { syntaxHighlight: false },
  vite: { resolve: { alias: { "ce-ui-src": UI_SRC, "repo-docs": DOCS_DIR } } },
  integrations: [
    starlight({
      title: "Footnote",
      description: "Open-source cold email that cites its sources, on your own Cloudflare account.",
      favicon: "/favicon.svg",
      expressiveCode: false,
      pagefind: true,
      customCss: ["./src/styles/theme.css", "./src/styles/starlight.css"],
      components: {
        SiteTitle: "./src/components/site-title.astro",
        MarkdownContent: "./src/components/markdown-content.astro",
      },
      sidebar,
    }),
  ],
});
