// @ts-check
/**
 * Size measurements for the budgets in docs/ARCHITECTURE.md. Limits come
 * from docs/plan/CONSTANTS.md (API_BUNDLE_MAX_KB, APP_INITIAL_JS_MAX_KB).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BYTES_PER_KB = 1024;

/**
 * Gzip size of one file, in bytes.
 * @param {string} file
 * @returns {number}
 */
export function gzipBytes(file) {
  return gzipSync(readFileSync(file)).length;
}

/**
 * Every file under `dir`, skipping source maps (they are not uploaded).
 * @param {string} dir
 * @returns {string[]}
 */
export function listBundleFiles(dir) {
  /** @type {string[]} */
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...listBundleFiles(path));
    else if (!name.endsWith(".map")) files.push(path);
  }
  return files.sort();
}

/**
 * The JavaScript a browser loads before the app starts: module scripts and
 * module preloads named in the built index.html.
 * @param {string} html
 * @returns {string[]} Paths as written in the HTML.
 */
export function initialScriptPaths(html) {
  /** @type {Set<string>} */
  const paths = new Set();
  for (const tag of html.match(/<script\b[^>]*>/g) ?? []) {
    const src = attribute(tag, "src");
    if (src && attribute(tag, "type") === "module") paths.add(src);
  }
  for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
    const href = attribute(tag, "href");
    if (href && attribute(tag, "rel") === "modulepreload") paths.add(href);
  }
  return [...paths];
}

/**
 * @param {string} tag
 * @param {string} name
 * @returns {string | undefined}
 */
function attribute(tag, name) {
  const match = new RegExp(`\\s${name}=["']([^"']*)["']`).exec(tag);
  return match?.[1];
}

/**
 * Total gzip size of a built app's initial JavaScript, in KB.
 * @param {string} distDir Folder holding index.html.
 * @returns {number}
 */
export function appInitialJsKb(distDir) {
  const html = readFileSync(join(distDir, "index.html"), "utf8");
  const files = initialScriptPaths(html)
    .filter((path) => !/^[a-z]+:\/\//i.test(path))
    .map((path) => join(distDir, path.replace(/^\//, "")));
  return toKb(files.reduce((total, file) => total + gzipBytes(file), 0));
}

/**
 * Total gzip size of a Worker bundle folder (wrangler --outdir), in KB.
 * @param {string} outDir
 * @returns {number}
 */
export function workerBundleKb(outDir) {
  return toKb(listBundleFiles(outDir).reduce((total, file) => total + gzipBytes(file), 0));
}

/**
 * @param {number} bytes
 * @returns {number}
 */
function toKb(bytes) {
  return Math.ceil(bytes / BYTES_PER_KB);
}

/**
 * @typedef {object} BudgetResult
 * @property {string} name
 * @property {"ok" | "over" | "skipped"} status
 * @property {string} detail
 */

/**
 * @param {string} name
 * @param {number} measuredKb
 * @param {number} limitKb
 * @returns {BudgetResult}
 */
export function judge(name, measuredKb, limitKb) {
  const status = measuredKb <= limitKb ? "ok" : "over";
  return { name, status, detail: `${measuredKb} KB of ${limitKb} KB` };
}
