/**
 * How an address an outside provider answers is read: trimmed, lower case,
 * one `@`, a local part of at most 64 characters (RFC 5321) and a domain
 * the shared domain rule accepts. Anything else is not an address.
 */
import { normalizeDomain } from "../discovery/domain.ts";

/** The longest local part (RFC 5321). */
const LONGEST_LOCAL_PART = 64;
const LOCAL_PART = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;

/** The address lower case, or null when it is not one. */
export function normalizeAddress(value: string): string | null {
  const address = value.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0 || address.indexOf("@") !== at) return null;
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  if (local.length > LONGEST_LOCAL_PART || !LOCAL_PART.test(local)) return null;
  return normalizeDomain(domain) === domain ? address : null;
}
