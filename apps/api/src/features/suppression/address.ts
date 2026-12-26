/**
 * How suppression names an address: the lower-case hex SHA-256 of the
 * address trimmed and lower-cased. The same address hashes the same in every
 * workspace, and the hash is all the suppression list keeps (AC-F023-4).
 */
import { z } from "zod";
import { hexOf, sha256Hex } from "../../platform/digest.ts";

export type AddressHash = string & { readonly __brand: "AddressHash" };

export const addressHashSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .transform((value) => value as AddressHash);

/** The address as suppression compares it: trimmed and lower case. */
export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

/** The SHA-256 hash the suppression list keeps for `address`. */
export async function addressHashOf(address: string): Promise<AddressHash> {
  return (await sha256Hex(normalizeAddress(address))) as AddressHash;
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
  const parsed = addressHashSchema.safeParse(hexOf(bytes));
  return parsed.success ? parsed.data : null;
}
