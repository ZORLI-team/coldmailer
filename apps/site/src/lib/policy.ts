/**
 * Policy numbers for the landing page's guardrails, parsed at build time from
 * docs/plan/CONSTANTS.md, the same table @ce/core/constants follows, so the
 * site never states a number the product does not use.
 */

/** Every constant in CONSTANTS.md's tables (`text`), by name, as its raw value text. */
export function parsePolicy(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of text.matchAll(/^\|\s*`([A-Z0-9_]+)`\s*\|\s*`([^`]+)`\s*\|/gm)) {
    if (match[1] && match[2]) values.set(match[1], match[2]);
  }
  return values;
}

/** One constant's number; fails the build when the constant is missing or not a number. */
export function policyNumber(policy: Map<string, string>, name: string): number {
  const value = Number(policy.get(name));
  if (!Number.isFinite(value)) throw new Error(`CONSTANTS.md has no number named ${name}`);
  return value;
}
