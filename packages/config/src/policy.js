// @ts-check
/**
 * Reads policy numbers from docs/plan/CONSTANTS.md, the single source the
 * constants module in @ce/core is checked against. Tooling (lint, budgets)
 * reads them here so no policy number is written twice.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const CONSTANTS_FILE = "docs/plan/CONSTANTS.md";

/** A table row: | `NAME` | `value` | unit | scope | meaning | */
const ROW = /^\|\s*`([A-Z][A-Z0-9_]*)`\s*\|\s*`([^`]+)`\s*\|/;

/**
 * @param {string} markdown
 * @returns {Map<string, unknown>}
 */
export function parsePolicyConstants(markdown) {
  /** @type {Map<string, unknown>} */
  const constants = new Map();
  for (const line of markdown.split("\n")) {
    const match = ROW.exec(line);
    if (!match?.[1] || match[2] === undefined) continue;
    if (constants.has(match[1]))
      throw new Error(`${match[1]} is listed twice in ${CONSTANTS_FILE}`);
    constants.set(match[1], /** @type {unknown} */ (JSON.parse(match[2])));
  }
  return constants;
}

/**
 * @param {string} root Repository root.
 * @returns {Map<string, unknown>}
 */
export function readPolicyConstants(root) {
  return parsePolicyConstants(readFileSync(join(root, CONSTANTS_FILE), "utf8"));
}

/**
 * @param {Map<string, unknown>} constants
 * @param {string} name
 * @returns {number}
 */
export function policyNumber(constants, name) {
  const value = constants.get(name);
  if (typeof value !== "number") throw new Error(`${name} in ${CONSTANTS_FILE} is not a number`);
  return value;
}
