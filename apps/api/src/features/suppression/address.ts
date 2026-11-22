/**
 * How suppression names an address: the lower-case hex SHA-256 of the
 * address trimmed and lower-cased. The same address hashes the same in every
 * workspace, and the hash is all the suppression list keeps (AC-F023-4).
 */
import { z } from "zod";

export type AddressHash = string & { readonly __brand: "AddressHash" };

export const addressHashSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .transform((value) => value as AddressHash);

/** The address as suppression compares it: trimmed and lower case. */
export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The SHA-256 hash the suppression list keeps for `address`. */
export async function addressHashOf(address: string): Promise<AddressHash> {
  const bytes = new TextEncoder().encode(normalizeAddress(address));
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))) as AddressHash;
}

/** The hash as 32 bytes, for the compact form in unsubscribe tokens. */
export function hashBytes(hash: AddressHash): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hash.length / 2);
  for (let index = 0; index < bytes.length; index += 1)
    bytes[index] = Number.parseInt(hash.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

/** The hash from its 32 bytes, or null when they are not 32. */
export function hashFromBytes(bytes: Uint8Array): AddressHash | null {
  const parsed = addressHashSchema.safeParse(hex(bytes));
  return parsed.success ? parsed.data : null;
}
