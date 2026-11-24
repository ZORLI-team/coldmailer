// @ts-check
/**
 * Type and breakpoints come from the design tokens too (CR-123, UI-6): the
 * app's stylesheets set font sizes and line heights only through the type
 * tokens (`font: var(--type-ui-…)`), never as raw px, and switch layout only
 * at the breakpoint tokens of design/system/tokens.json. Media queries
 * cannot read custom properties, so a query writes a token's value (min-width)
 * or just under it (max-width: value - 0.02px); this test holds the two
 * together, with the shell's viewport.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";

const APP_SOURCE = "apps/app/src";

/** @returns {string[]} The px values of the breakpoint tokens, such as "834". */
function breakpointValues() {
  const tokens = JSON.parse(readFileSync(join(repoRoot, "design/system/tokens.json"), "utf8"));
  /** @type {{ name: string, value: string }[]} */
  const list = tokens.breakpoint.tokens;
  return list.map((token) => token.value.replace(/px$/, ""));
}

/** @returns {Set<string>} Widths a media query may name: each token, and just under it. */
function allowedWidths() {
  return new Set(breakpointValues().flatMap((value) => [value, (Number(value) - 0.02).toFixed(2)]));
}

/** @returns {string[]} Repository-relative CSS files of the app. */
function appStylesheets() {
  /** @type {string[]} */
  const files = [];
  /** @param {string} dir */
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".css")) files.push(relative(repoRoot, path));
    }
  };
  walk(join(repoRoot, APP_SOURCE));
  return files;
}

/**
 * A font size or line height written in px.
 * @param {string} line
 */
export function rawTypeSize(line) {
  return /^\s*(font|font-size|line-height)\s*:[^;]*\d+(\.\d+)?px/.test(line);
}

/**
 * Widths of a media query that are not a breakpoint token.
 * @param {string} line
 * @param {Set<string>} allowed
 * @returns {string[]}
 */
export function strayWidths(line, allowed) {
  if (!line.includes("@media")) return [];
  return [...line.matchAll(/(?:min|max)-width:\s*([\d.]+)px/g)]
    .map((match) => match[1] ?? "")
    .filter((width) => !allowed.has(Number(width).toFixed(2)) && !allowed.has(width));
}

/**
 * @param {(line: string) => string | null} bad What is wrong with a line, or null.
 * @returns {string[]} "path:line: text" for every offending line.
 */
function offending(bad) {
  return appStylesheets().flatMap((file) =>
    readFileSync(join(repoRoot, file), "utf8")
      .split("\n")
      .flatMap((line, index) => {
        const problem = bad(line);
        return problem === null ? [] : [`${file}:${String(index + 1)}: ${problem}: ${line.trim()}`];
      }),
  );
}

describe("CR-123 type and breakpoints from the tokens", () => {
  const allowed = allowedWidths();

  it("UI-6 finds the app's stylesheets and the app shell's breakpoints", () => {
    expect(appStylesheets().length).toBeGreaterThan(10);
    expect(breakpointValues()).toEqual(expect.arrayContaining(["834", "1200"]));
  });

  it("UI-6 no raw px font size or line height in the app's CSS", () => {
    expect(offending((line) => (rawTypeSize(line) ? "raw type size" : null))).toEqual([]);
  });

  it("UI-6 media queries switch only at the breakpoint tokens", () => {
    expect(
      offending((line) => {
        const stray = strayWidths(line, allowed);
        return stray.length === 0 ? null : `not a breakpoint token (${stray.join(", ")})`;
      }),
    ).toEqual([]);
  });

  it("UI-6 the shell's viewport queries name the app's breakpoint tokens", () => {
    const viewport = readFileSync(
      join(repoRoot, APP_SOURCE, "components/layout/viewport.ts"),
      "utf8",
    );
    expect(viewport).toContain('"(max-width: 833.98px)"');
    expect(viewport).toContain('"(max-width: 1199.98px)"');
    expect(strayWidths("@media (max-width: 833.98px) and (min-width: 1200px)", allowed)).toEqual(
      [],
    );
  });

  it("UI-6 the checks catch what they are for", () => {
    expect(rawTypeSize("  font-size: 24px;")).toBe(true);
    expect(rawTypeSize("  font: 700 13px/1 var(--font-sans);")).toBe(true);
    expect(rawTypeSize("  line-height: 20px;")).toBe(true);
    expect(rawTypeSize("  font: var(--type-ui-small);")).toBe(false);
    expect(rawTypeSize("  min-height: 44px;")).toBe(false);
    expect(strayWidths("@media (max-width: 900px) {", allowed)).toEqual(["900"]);
    expect(strayWidths("@media (max-width: 767.98px) {", allowed)).toEqual([]);
  });
});
