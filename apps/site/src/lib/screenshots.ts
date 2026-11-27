/**
 * The app screenshots the published guides show (CR-126): once the site is
 * built, each one a published page points at is copied from the repository
 * to the same path in the build (`/docs/screenshots/...`), and no other.
 */
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { screenshotsIn } from "./markdown.ts";
import { PUBLISHED_DOCS } from "./published-docs.ts";

/** Every screenshot the published pages show, as repository paths. */
export function publishedScreenshots(repoRoot: string): string[] {
  const shown = PUBLISHED_DOCS.flatMap((doc) =>
    screenshotsIn(readFileSync(join(repoRoot, doc.source), "utf8"), doc.source),
  );
  return [...new Set(shown)];
}

/** Copies them into the build at `repoRoot`'s paths. */
export function screenshotsIntegration(repoRoot: string): AstroIntegration {
  return {
    name: "published-screenshots",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const out = fileURLToPath(dir);
        for (const file of publishedScreenshots(repoRoot)) {
          mkdirSync(dirname(join(out, file)), { recursive: true });
          copyFileSync(join(repoRoot, file), join(out, file));
        }
      },
    },
  };
}
