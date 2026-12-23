/** Small readers shared by the scheduling adapters. */
import { unreadable } from "./errors.ts";

export function jsonOf(body: string, provider: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return unreadable(provider);
  }
}

/** An ISO time in milliseconds, or null when missing or not a time. */
export function timeOf(value: string | null | undefined): number | null {
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? null : time;
}

/** Trimmed, lower case, once each, without what is not an address. */
export function addressesOf(values: readonly (string | null | undefined)[]): string[] {
  const addresses = values.map((value) => (value ?? "").trim().toLowerCase());
  return [...new Set(addresses.filter((address) => /^[^@\s]+@[^@\s]+$/.test(address)))];
}
