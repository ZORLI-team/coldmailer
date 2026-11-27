/**
 * The docs collection's loader: reads each published Markdown file from the
 * repository (docs/ and CHANGELOG.md), so the site's pages change in the same
 * commit as the docs they come from (AC-F054-2), and writes the docs home page
 * that lists them.
 */
import { BRAND } from "@ce/brand";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Loader, LoaderContext } from "astro/loaders";
import {
  focusableScrollRegions,
  pageParts,
  rewriteLinks,
  withoutInternalIds,
  type PageParts,
} from "./markdown.ts";
import { DOC_GROUPS, DOCS_HOME_SLUG, PUBLISHED_DOCS, pathOf } from "./published-docs.ts";

interface LoadedPage extends PageParts {
  slug: string;
}

/** Reads and prepares every published page from the repository at `repoRoot`. */
export function readPublishedPages(repoRoot: string): LoadedPage[] {
  const pages = PUBLISHED_DOCS.map((doc) => {
    const parts = pageParts(readFileSync(join(repoRoot, doc.source), "utf8"), doc.slug);
    const body = withoutInternalIds(rewriteLinks(parts.body, doc.source));
    return { ...parts, slug: doc.slug, description: withoutInternalIds(parts.description), body };
  });
  return [docsHome(pages), ...pages];
}

/** The docs home: every published page by group, with its first paragraph. */
function docsHome(pages: LoadedPage[]): LoadedPage {
  const sections = DOC_GROUPS.map((group) => {
    const items = PUBLISHED_DOCS.filter((doc) => doc.group === group).map((doc) => {
      const page = pages.find((candidate) => candidate.slug === doc.slug);
      return page ? `- [${page.title}](${pathOf(page.slug)}): ${page.description}` : "";
    });
    return items.length === 0 ? "" : `## ${group}\n\n${items.join("\n")}\n`;
  });
  const intro = `${BRAND.name} is open source and runs on your own Cloudflare account. These pages come from the \`docs/\` folder of the repository, so they change with the code. Start with the self-hosting guide; it takes about an hour. Once your instance runs, [Getting started](${pathOf("docs/guide/getting-started")}) walks you through your first campaign, step by step.`;
  return {
    slug: DOCS_HOME_SLUG,
    title: "Documentation",
    description: `Self-hosting, configuration, domains, backups and the changelog for ${BRAND.name}.`,
    body: `${intro}\n\n${sections.filter(Boolean).join("\n")}`,
  };
}

/** The repository root: the site lives in apps/site. */
export function repoRootOf(siteRoot: URL): string {
  return fileURLToPath(new URL("../../", siteRoot));
}

/** Loads the published pages into the collection, rendering their Markdown. */
export function repoDocsLoader(): Loader {
  const load = async (context: LoaderContext): Promise<void> => {
    const repoRoot = repoRootOf(context.config.root);
    context.store.clear();
    for (const page of readPublishedPages(repoRoot)) {
      const data = await context.parseData({
        id: page.slug,
        data: { title: page.title, description: page.description },
      });
      const rendered = await context.renderMarkdown(page.body);
      context.store.set({
        id: page.slug,
        data,
        body: page.body,
        rendered: { ...rendered, html: focusableScrollRegions(rendered.html) },
        digest: context.generateDigest(page.body),
      });
    }
  };
  return {
    name: "repo-docs-loader",
    load: async (context) => {
      await load(context);
      const repoRoot = repoRootOf(context.config.root);
      const files = PUBLISHED_DOCS.map((doc) => join(repoRoot, doc.source));
      context.watcher?.add(files);
      context.watcher?.on("change", (changed) => {
        if (files.includes(changed)) void load(context);
      });
    },
  };
}
