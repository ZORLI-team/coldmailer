/**
 * Unsubscribe tokens: the `{token}` of `/u/{token}`. A token names the
 * workspace the email came from, the recipient's address hash (never the
 * address) and, when known, the message, and is signed with HMAC-SHA256
 * under a key derived from MASTER_KEY with HKDF (D-024: no new variable, no
 * vault read on the send path). Tokens do not expire: an unsubscribe link
 * must keep working for as long as the email is kept.
 *
 * Form: `1.<workspace id>.<hash, base64url>.<message id or ->.<signature, base64url>`.
 */
import { UNSUBSCRIBE_TOKEN_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import { fromBase64, KEY_BYTES } from "../../platform/vault/crypto.ts";
import { VAULT_ERRORS } from "../../platform/vault/index.ts";
import { hashBytes, hashFromBytes, type AddressHash } from "./address.ts";

const VERSION = "1";
const NO_MESSAGE = "-";
const SEPARATOR = ".";
const PARTS = 5;
// An identifier, not the brand: it must not follow a rebrand (CR-120).
const KEY_INFO = "coldmailer:unsubscribe-token:1";
export interface UnsubscribeToken {
  workspaceId: Id<"ws">;
  addressHash: AddressHash;
  messageId: Id<"msg"> | null;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  try {
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

const keys = new Map<string, Promise<CryptoKey>>();

/** The HMAC key for tokens, derived from MASTER_KEY; refuses a missing or malformed key. */
export function signingKey(masterKey: string | undefined): Promise<CryptoKey> {
  const text = masterKey?.trim() ?? "";
  if (text === "") return Promise.reject(new AppError(VAULT_ERRORS.masterKeyMissing));
  const raw = fromBase64(text);
  if (raw === null || raw.length !== KEY_BYTES)
    return Promise.reject(new AppError(VAULT_ERRORS.masterKeyInvalid));
  const known = keys.get(text);
  if (known !== undefined) return known;
  const derived = crypto.subtle
    .importKey("raw", new Uint8Array(raw), "HKDF", false, ["deriveKey"])
    .then((base) =>
      crypto.subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new Uint8Array(0),
          info: new TextEncoder().encode(KEY_INFO),
        },
        base,
        { name: "HMAC", hash: "SHA-256", length: KEY_BYTES * 8 },
        false,
        ["sign", "verify"],
      ),
    );
  keys.set(text, derived);
  return derived;
}

function signedPart(token: UnsubscribeToken): string {
  return [
    VERSION,
    token.workspaceId,
    toBase64Url(hashBytes(token.addressHash)),
    token.messageId ?? NO_MESSAGE,
  ].join(SEPARATOR);
}

/** Signs a token for the recipient's address hash. */
export async function createUnsubscribeToken(
  masterKey: string | undefined,
  token: UnsubscribeToken,
): Promise<string> {
  const payload = signedPart(token);
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(masterKey),
    new TextEncoder().encode(payload),
  );
  return `${payload}${SEPARATOR}${toBase64Url(new Uint8Array(signature))}`;
}

function parts(text: string): UnsubscribeToken | null {
  const [version, workspace, hash, message] = text.split(SEPARATOR);
  if (version !== VERSION) return null;
  const workspaceId = idSchema("ws").safeParse(workspace);
  const bytes = fromBase64Url(hash ?? "");
  const addressHash = bytes === null ? null : hashFromBytes(bytes);
  const messageId = message === NO_MESSAGE ? null : idSchema("msg").safeParse(message);
  if (!workspaceId.success || addressHash === null) return null;
  if (messageId !== null && !messageId.success) return null;
  return {
    workspaceId: workspaceId.data,
    addressHash,
    messageId: messageId === null ? null : messageId.data,
  };
}

/** The token's contents when its signature is ours; null for anything else. */
export async function readUnsubscribeToken(
  masterKey: string | undefined,
  text: string,
): Promise<UnsubscribeToken | null> {
  if (text.length > UNSUBSCRIBE_TOKEN_MAX_CHARACTERS) return null;
  const split = text.split(SEPARATOR);
  if (split.length !== PARTS) return null;
  const token = parts(text);
  const signatureText = split[PARTS - 1] ?? "";
  const signature = fromBase64Url(signatureText);
  if (token === null || signature === null) return null;
  // Only the one spelling we sign: another encoding of the same values is not ours.
  if (signedPart(token) !== split.slice(0, PARTS - 1).join(SEPARATOR)) return null;
  if (toBase64Url(signature) !== signatureText) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await signingKey(masterKey),
    signature,
    new TextEncoder().encode(signedPart(token)),
  );
  return valid ? token : null;
}
