/**
 * IP truncation before storage (AC-F046-3): an IPv4 address keeps its first
 * IP_TRUNCATE_V4_BITS bits, an IPv6 address its first IP_TRUNCATE_V6_BITS,
 * written as a network prefix (`203.0.113.0/24`, `2001:db8:85a3::/48`).
 * The full address is never stored or logged.
 */
import { IP_TRUNCATE_V4_BITS, IP_TRUNCATE_V6_BITS } from "@ce/core/constants";

const V4_OCTETS = 4;
const OCTET_BITS = 8;
const V6_GROUPS = 8;
const GROUP_BITS = 16;
const HEX = 16;
const OCTET_LIMIT = 2 ** OCTET_BITS - 1;
const GROUP_LIMIT = 2 ** GROUP_BITS - 1;

/** Keeps the top `bits` of a `width`-bit value. */
function masked(value: number, width: number, bits: number): number {
  const keep = Math.max(Math.min(bits, width), 0);
  if (keep === 0) return 0;
  const shift = width - keep;
  return Math.floor(value / 2 ** shift) * 2 ** shift;
}

function truncateV4(address: string): string | null {
  const parts = address.split(".");
  if (parts.length !== V4_OCTETS || !parts.every((part) => /^\d{1,3}$/.test(part))) return null;
  const octets = parts.map(Number);
  if (octets.some((octet) => octet > OCTET_LIMIT)) return null;
  const kept = octets.map((octet, index) =>
    masked(octet, OCTET_BITS, IP_TRUNCATE_V4_BITS - index * OCTET_BITS),
  );
  return `${kept.join(".")}/${String(IP_TRUNCATE_V4_BITS)}`;
}

/** The eight groups of an IPv6 address (`::` expanded); null when it is not one. */
function groupsOf(address: string): number[] | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const split = (text: string | undefined) =>
    text === undefined || text === "" ? [] : text.split(":");
  const head = split(halves[0]);
  const tail = split(halves[1]);
  const missing = V6_GROUPS - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 1 ? 0 : missing).fill("0"), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
  return groups.map((group) => parseInt(group, HEX));
}

function truncateV6(address: string): string | null {
  const groups = groupsOf(address);
  if (groups === null || groups.some((group) => group > GROUP_LIMIT)) return null;
  const kept = groups.map((group, index) =>
    masked(group, GROUP_BITS, IP_TRUNCATE_V6_BITS - index * GROUP_BITS),
  );
  let last = kept.length;
  while (last > 0 && kept[last - 1] === 0) last -= 1;
  const shown = kept.slice(0, last).map((group) => group.toString(HEX));
  const prefix = last === V6_GROUPS ? shown.join(":") : `${shown.join(":")}::`;
  return `${prefix}/${String(IP_TRUNCATE_V6_BITS)}`;
}

/** The address as the prefix kept; null for anything that is not an IP address. */
export function truncateIp(address: string | null): string | null {
  if (address === null) return null;
  const text = address.trim();
  // An IPv4 address written as IPv6 (`::ffff:203.0.113.5`) is truncated as IPv4.
  if (text.includes(":") && text.includes("."))
    return truncateV4(text.slice(text.lastIndexOf(":") + 1));
  return text.includes(":") ? truncateV6(text) : truncateV4(text);
}
