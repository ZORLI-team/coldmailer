// @ts-check
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { appInitialJsKb, initialScriptPaths, judge, workerBundleKb } from "../src/budget.js";

/** @type {string[]} */
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * @param {Record<string, string>} files
 * @returns {string}
 */
function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), "ce-budget-test-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

/**
 * @param {string[]} contents
 * @returns {number}
 */
function expectedKb(contents) {
  return Math.ceil(contents.reduce((total, text) => total + gzipSync(text).length, 0) / 1024);
}

const big = "export const x = 1;\n".repeat(4000);

describe("CL-PERF-01 budgets", () => {
  it("finds the module scripts and preloads a page loads first", () => {
    const html =
      '<script type="module" crossorigin src="/assets/main.js"></script><link rel="modulepreload" href="/assets/vendor.js"><script src="/legacy.js"></script><link rel="stylesheet" href="/a.css">';
    expect(initialScriptPaths(html)).toEqual(["/assets/main.js", "/assets/vendor.js"]);
  });

  it("measures only the initial JavaScript of a built app", () => {
    const dist = folder({
      "index.html":
        '<script type="module" src="/assets/main.js"></script><link rel="modulepreload" href="/assets/vendor.js"><script type="module" src="https://example.com/x.js"></script>',
      "assets/main.js": big,
      "assets/vendor.js": "export const y = 2;",
      "assets/lazy-route.js": big + big,
    });
    expect(appInitialJsKb(dist)).toBe(expectedKb([big, "export const y = 2;"]));
  });

  it("measures a Worker bundle without its source maps", () => {
    const out = folder({ "index.js": big, "chunks/a.js": "export {};", "index.js.map": big + big });
    expect(workerBundleKb(out)).toBe(expectedKb([big, "export {};"]));
  });

  it("passes at the limit and fails over it", () => {
    expect(judge("API", 3072, 3072).status).toBe("ok");
    expect(judge("API", 3073, 3072)).toEqual({
      name: "API",
      status: "over",
      detail: "3073 KB of 3072 KB",
    });
  });
});
