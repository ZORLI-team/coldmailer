// @ts-check
/**
 * The sources of everything a person sees (CR-120): the app, the site, the
 * API and @ce/ui, without tests, fixtures and generated files. The checks that
 * colours and the product's name come from one place walk these.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { repoRoot } from "./helpers.js";

const SOURCE = /\.(ts|tsx|mts|js|mjs|css|astro|json|html)$/;
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  ".astro",
  ".wrangler",
  "test",
  "e2e",
  "fixtures",
]);
const TEST_FILE = /\.(test|spec)\.[a-z]+$/;

/**
 * Generated or copied files, which are the central place itself.
 * @type {readonly string[]}
 */
const CENTRAL = [
  "packages/ui/src/tokens/",
  "packages/ui/src/styles/components.css",
  "packages/ui/src/styles/shadcn-theme.css",
  "apps/app/src/route-tree.gen.ts",
];

/**
 * @param {string} dir Repository-relative folder.
 * @returns {string[]} Repository-relative files under it.
 */
function sourcesUnder(dir) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} abs */
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const path = join(abs, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(path);
      } else if (SOURCE.test(entry.name) && !TEST_FILE.test(entry.name)) {
        files.push(relative(repoRoot, path));
      }
    }
  };
  walk(join(repoRoot, dir));
  return files.filter((file) => !CENTRAL.some((prefix) => file.startsWith(prefix)));
}

/** Repository-relative files that ship. */
export const SHIPPED = [
  ...sourcesUnder("apps/app/src"),
  ...sourcesUnder("apps/site/src"),
  ...sourcesUnder("apps/api/src"),
  ...sourcesUnder("packages/ui/src"),
  "apps/app/index.html",
  "apps/site/astro.config.ts",
  "packages/ui/harness/index.html",
];

/**
 * Lines of `file` that match `bad`, as "path:line: text".
 * @param {string} file
 * @param {(line: string) => boolean} bad
 * @returns {string[]}
 */
export function offending(file, bad) {
  return readFileSync(join(repoRoot, file), "utf8")
    .split("\n")
    .flatMap((line, index) => (bad(line) ? [`${file}:${String(index + 1)}: ${line.trim()}`] : []));
}
