// @ts-check
/**
 * Everything a person sees comes from the central place (CR-120): colours
 * from the design tokens (design/system/tokens.json, generated into
 * @ce/ui), and the product's name from the brand config (@ce/brand). This
 * walks the shipped sources of the app, the site, the API and @ce/ui and
 * fails on a colour literal or on the product's name written out.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { hasRawValue } from "../eslint/rules/no-raw-design-values.js";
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

const SHIPPED = [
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
function offending(file, bad) {
  return readFileSync(join(repoRoot, file), "utf8")
    .split("\n")
    .flatMap((line, index) => (bad(line) ? [`${file}:${String(index + 1)}: ${line.trim()}`] : []));
}

/**
 * The machine name used where people read it: `coldmailer` as a word,
 * except as part of an identifier (`coldmailer:vault:…`,
 * `coldmailer-setup-check`, `Coldmailer-Signature`) or an example address
 * (`api.coldmailer.example`, `hooks.example.com/coldmailer`).
 * @param {string} line
 */
function slugAsName(line) {
  return /(^|[^\w.:/-])coldmailer(?![\w:.-])/i.test(line);
}

describe("CR-120 one central place for colours and the brand", () => {
  it("finds the shipped sources", () => {
    expect(SHIPPED.length).toBeGreaterThan(300);
    expect(SHIPPED).toContain("apps/api/src/http/routes/unsubscribe/page.ts");
    expect(SHIPPED).not.toContain("packages/ui/src/tokens/values.gen.ts");
  });

  it("CR-120 no colour literal outside the generated tokens", () => {
    expect(SHIPPED.flatMap((file) => offending(file, hasRawValue))).toEqual([]);
  });

  it("CR-120 the product's name comes from @ce/brand, never written out", () => {
    const name = /Footnote/;
    expect(SHIPPED.flatMap((file) => offending(file, (line) => name.test(line)))).toEqual([]);
  });

  it("CR-120 the machine name is never shown to people as the product's name", () => {
    expect(SHIPPED.flatMap((file) => offending(file, slugAsName))).toEqual([]);
  });

  it("CR-120 the repository and docs links come from @ce/brand", () => {
    const repository = /github\.com\/ZORLI-team/i;
    expect(SHIPPED.flatMap((file) => offending(file, (line) => repository.test(line)))).toEqual([]);
  });

  it("CR-120 the checks catch what they are for", () => {
    expect(hasRawValue("color: #2350c8;")).toBe(true);
    expect(hasRawValue("background: rgba(24, 33, 43, 0.45);")).toBe(true);
    expect(hasRawValue("color: var(--accent);")).toBe(false);
    expect(slugAsName('title: "coldmailer needs a look"')).toBe(true);
    expect(slugAsName("In coldmailer, draft an offer")).toBe(true);
    expect(slugAsName('const KEY_INFO = "coldmailer:tracking-token:1";')).toBe(false);
    expect(slugAsName('eventId: "Coldmailer-Event-Id",')).toBe(false);
    expect(slugAsName('example: "https://hooks.example.com/coldmailer",')).toBe(false);
    expect(slugAsName('zoneName: "track.coldmailer.example",')).toBe(false);
  });
});
