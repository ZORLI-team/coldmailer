/**
 * An API key (AC-F048-3): `cmk.<workspace id>.<key id>.<secret>`, where the
 * secret is 32 random bytes in base64url. The key names its workspace and
 * its row; only the SHA-256 hash of the secret is stored, and a presented
 * key is compared with it in constant time.
 */
import { idSchema, type Id } from "@ce/core/ids";
import { API_KEY_SHOWN_CHARACTERS } from "@ce/core/constants";

export const KEY_PREFIX = "cmk";
const SECRET_BYTES = 32;
const SECRET = /^[A-Za-z0-9_-]{43}$/;

export interface ParsedKey {
  workspaceId: Id<"ws">;
  keyId: Id<"key">;
  secret: string;
}

function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashOf(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A new key for `keyId` in `workspaceId`, its secret's hash and the characters shown later. */
export async function newKey(workspaceId: Id<"ws">, keyId: Id<"key">) {
  const secret = base64Url(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)));
  return {
    token: [KEY_PREFIX, workspaceId, keyId, secret].join("."),
    secretHash: await hashOf(secret),
    prefix: secret.slice(0, API_KEY_SHOWN_CHARACTERS),
  };
}

/** The parts of a presented key, or null when it is not one. */
export function parseKey(token: string): ParsedKey | null {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== KEY_PREFIX) return null;
  const [, workspace, key, secret] = parts;
  const workspaceId = idSchema("ws").safeParse(workspace);
  const keyId = idSchema("key").safeParse(key);
  if (!workspaceId.success || !keyId.success || secret === undefined || !SECRET.test(secret))
    return null;
  return { workspaceId: workspaceId.data, keyId: keyId.data, secret };
}

/** Whether two hex hashes are equal, in constant time. */
export function sameHash(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

/** Whether `value` looks like an API key (so the request is not a session's). */
export function looksLikeKey(value: string): boolean {
  return value.startsWith(`${KEY_PREFIX}.`);
}
