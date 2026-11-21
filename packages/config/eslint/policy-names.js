// @ts-check
/** Names of the policy constants in docs/plan/CONSTANTS.md, read once per repository root. */
import { readPolicyConstants } from "../src/policy.js";

/** @type {Map<string, Set<string>>} */
const cache = new Map();

/**
 * @param {string} root
 * @returns {Set<string>}
 */
export function policyConstantNames(root) {
  let names = cache.get(root);
  if (!names) {
    names = new Set(readPolicyConstants(root).keys());
    cache.set(root, names);
  }
  return names;
}
