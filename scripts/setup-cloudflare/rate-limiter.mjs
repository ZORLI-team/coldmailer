// @ts-check
/**
 * The self-host rate limiters' namespace ids (CR-117), for config.mjs.
 */

/** Self-host namespace ids are six digits, well inside Cloudflare's positive integers. */
const NAMESPACE_ID_FIRST = 100_000;
const NAMESPACE_ID_COUNT = 900_000;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * A rate limiter's `namespace_id` for this prefix (CR-117). Cloudflare keeps
 * one counter per namespace id and key across the whole account, so two
 * instances sharing staging's id would share their limits. The id is the
 * FNV-1a hash of the prefix and binding, folded into 100000 to 999999: the
 * same on every run for one prefix, different between prefixes (bar a one in
 * 900,000 clash), and never staging's small hand-picked ids.
 * @param {string} prefix
 * @param {string} binding
 * @returns {string}
 */
export function rateLimitNamespaceId(prefix, binding) {
  let hash = FNV_OFFSET;
  for (const char of `${prefix}:${binding}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return String(NAMESPACE_ID_FIRST + (hash % NAMESPACE_ID_COUNT));
}
