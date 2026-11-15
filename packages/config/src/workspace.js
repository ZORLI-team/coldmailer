// @ts-check
/**
 * Finds the repository root and lists the workspace packages, so tools and
 * lint rules work the same from the root, a package folder or an editor.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const WORKSPACE_FILE = "pnpm-workspace.yaml";

/** @type {Map<string, string | null>} */
const rootCache = new Map();

/**
 * Walks up from `fromDir` to the folder holding pnpm-workspace.yaml.
 * @param {string} fromDir
 * @returns {string | null}
 */
export function findRepoRoot(fromDir) {
  const cached = rootCache.get(fromDir);
  if (cached !== undefined) return cached;
  let dir = fromDir;
  for (;;) {
    if (existsSync(join(dir, WORKSPACE_FILE))) break;
    const parent = dirname(dir);
    if (parent === dir) {
      rootCache.set(fromDir, null);
      return null;
    }
    dir = parent;
  }
  rootCache.set(fromDir, dir);
  return dir;
}

/**
 * Like findRepoRoot, but fails loudly: tools cannot run outside the repository.
 * @param {string} fromDir
 * @returns {string}
 */
export function requireRepoRoot(fromDir) {
  const root = findRepoRoot(fromDir);
  if (root === null) throw new Error(`No ${WORKSPACE_FILE} above ${fromDir}`);
  return root;
}

/**
 * Reads the `packages:` globs from pnpm-workspace.yaml. Only `<dir>/*` and
 * plain folder entries are supported, which is all this repository uses.
 * @param {string} root
 * @returns {string[]}
 */
export function readWorkspaceGlobs(root) {
  const text = readFileSync(join(root, WORKSPACE_FILE), "utf8");
  /** @type {string[]} */
  const globs = [];
  let inPackages = false;
  for (const line of text.split("\n")) {
    if (/^packages:\s*$/.test(line)) {
      inPackages = true;
      continue;
    }
    if (inPackages) {
      const item = /^\s+-\s+["']?([^"'#\s]+)["']?/.exec(line);
      if (item?.[1]) globs.push(item[1]);
      else if (/^\S/.test(line)) inPackages = false;
    }
  }
  return globs;
}

/**
 * @typedef {object} WorkspacePackage
 * @property {string} dir Folder relative to the root, with forward slashes.
 * @property {string} path Absolute folder path.
 * @property {Record<string, unknown>} manifest Parsed package.json.
 */

/**
 * Lists every workspace package that has a package.json.
 * @param {string} root
 * @returns {WorkspacePackage[]}
 */
export function listWorkspacePackages(root) {
  /** @type {WorkspacePackage[]} */
  const found = [];
  for (const glob of readWorkspaceGlobs(root)) {
    const parent = glob.endsWith("/*") ? glob.slice(0, -2) : null;
    const dirs = parent === null ? [glob] : listChildDirs(join(root, parent), parent);
    for (const dir of dirs) {
      const manifestPath = join(root, dir, "package.json");
      if (!existsSync(manifestPath)) continue;
      found.push({ dir, path: join(root, dir), manifest: readJson(manifestPath) });
    }
  }
  return found.sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * @param {string} absParent
 * @param {string} relParent
 * @returns {string[]}
 */
function listChildDirs(absParent, relParent) {
  if (!existsSync(absParent)) return [];
  return readdirSync(absParent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${relParent}/${entry.name}`);
}

/**
 * @param {string} file
 * @returns {Record<string, unknown>}
 */
export function readJson(file) {
  const value = /** @type {unknown} */ (JSON.parse(readFileSync(file, "utf8")));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${file} does not hold a JSON object`);
  }
  return /** @type {Record<string, unknown>} */ (value);
}

/**
 * Path of `file` relative to `root`, always with forward slashes.
 * @param {string} root
 * @param {string} file
 * @returns {string}
 */
export function toPosixRelative(root, file) {
  return relative(root, file).split(sep).join("/");
}
