// @ts-check
/**
 * File classes the lint rules share. Paths are relative to the repository
 * root with forward slashes.
 */
import { isAbsolute } from "node:path";
import { findRepoRoot, toPosixRelative } from "../src/workspace.js";
import { dirname } from "node:path";

/** Tests, fixtures and test-runner configs. */
const TEST_FILE =
  /(^|\/)(test|tests|e2e|__tests__|fixtures)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(vitest|playwright)(\.[a-z0-9-]+)?\.config\.[cm]?[jt]s$/;

/**
 * @param {string} relPath
 * @returns {boolean}
 */
export function isTestFile(relPath) {
  return TEST_FILE.test(relPath);
}

/**
 * The linted file as { root, rel }, or null when it is not a real file in
 * this repository (for example text piped through stdin).
 * @param {{ filename: string }} context
 * @returns {{ root: string, rel: string } | null}
 */
export function repoFile(context) {
  const file = context.filename;
  if (!isAbsolute(file)) return null;
  const root = findRepoRoot(dirname(file));
  if (root === null) return null;
  return { root, rel: toPosixRelative(root, file) };
}
