/** The docs collection, read from the repository's docs/ folder (AC-F054-2). */
import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { repoDocsLoader } from "./lib/docs-loader.ts";

export const collections = {
  docs: defineCollection({ loader: repoDocsLoader(), schema: docsSchema() }),
};
