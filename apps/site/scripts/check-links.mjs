// @ts-check
/**
 * Link checker for the built site (T-068 step 3, part of `pnpm verify` through
 * the site's tests): every link, image, script and stylesheet a page names on
 * the site itself must exist in dist/, and every #fragment must name an id on
 * its target page. Links to other hosts are not fetched (no network in checks).
 *
 * Usage: node scripts/check-links.mjs dist
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REFERENCE = /<(a|link|img|script|source)\b[^>]*?\s(href|src)="([^"]*)"/g;
const ID = /\sid="([^"]+)"/g;
const SKIP = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Every .html file under `dir`.
 * @param {string} dir
 * @returns {string[]}
 */
function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

/**
 * The file in `dist` a site path names, or undefined.
 * @param {string} dist
 * @param {string} path
 * @returns {string | undefined}
 */
function fileFor(dist, path) {
  const target = join(dist, decodeURIComponent(path));
  if (!target.startsWith(dist)) return undefined;
  return [target, join(target, "index.html")].find(
    (file) => existsSync(file) && statSync(file).isFile(),
  );
}

/**
 * The ids on a page, cached per file.
 * @param {Map<string, Set<string>>} cache
 * @param {string} file
 * @returns {Set<string>}
 */
function idsOf(cache, file) {
  let ids = cache.get(file);
  if (!ids) {
    ids = new Set([...readFileSync(file, "utf8").matchAll(ID)].map((match) => match[1] ?? ""));
    cache.set(file, ids);
  }
  return ids;
}

/**
 * Every broken reference in the built site at `distDir`, as readable lines.
 * @param {string} distDir
 * @returns {string[]}
 */
export function checkLinks(distDir) {
  const dist = resolve(distDir);
  /** @type {Map<string, Set<string>>} */
  const ids = new Map();
  /** @type {string[]} */
  const problems = [];
  for (const page of htmlFiles(dist)) {
    const pagePath = `/${relative(dist, dirname(page)).split(sep).join("/")}/`.replace("//", "/");
    const html = readFileSync(page, "utf8");
    for (const match of html.matchAll(REFERENCE)) {
      const reference = (match[3] ?? "").replaceAll("&amp;", "&");
      if (reference === "" || SKIP.test(reference)) continue;
      const [pathPart = "", fragment = ""] = reference.split("#");
      const path = new URL(pathPart.split("?")[0] ?? "", `http://site${pagePath}`).pathname;
      const target = pathPart === "" ? page : fileFor(dist, path);
      const where = relative(dist, page);
      if (!target) problems.push(`${where}: ${reference} does not exist`);
      else if (fragment && target.endsWith(".html") && !idsOf(ids, target).has(fragment))
        problems.push(`${where}: ${reference} names no id "${fragment}"`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkLinks(process.argv[2] ?? "dist");
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stdout.write(`check-links: ${problems.length} broken\n`);
  process.exit(problems.length === 0 ? 0 : 1);
}
