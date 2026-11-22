/**
 * Tracking tokens (AC-F046-1): the `{token}` of `/c/{token}` and
 * `/o/{token}`. A click token names a message and a link's position in it,
 * an open token only the message; neither carries a URL, so a tracking host
 * redirects only to a destination stored when the email was sent. Both are
 * signed with HMAC-SHA256 over the workspace, the kind and the ids, under a
 * key derived from MASTER_KEY with HKDF (D-024: no new variable), so a
 * token is good only on its own workspace's tracking hosts and cannot be
 * altered or made up.
 *
 * Forms: `<message id>.<position>.<signature>` and `<message id>.<signature>`,
 * the signature base64url of the first TOKEN_SIGNATURE_BYTES bytes.
 */
import { AppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import { fromBase64, KEY_BYTES } from "../../platform/vault/crypto.ts";
import { VAULT_ERRORS } from "../../platform/vault/index.ts";

// An identifier, not the brand: it must not follow a rebrand (CR-120).
const KEY_INFO = "coldmailer:tracking-token:1";
const SEPARATOR = ".";
/** 128 bits of the HMAC: plenty against guessing, and a short link. */
const TOKEN_SIGNATURE_BYTES = 16;
const POSITION = /^[1-9][0-9]{0,3}$/;
const SIGNATURE = /^[A-Za-z0-9_-]{22}$/;

export interface ClickToken {
  messageId: Id<"msg">;
  position: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const keys = new Map<string, Promise<CryptoKey>>();

/** The HMAC key for tracking tokens; refuses a missing or malformed MASTER_KEY. */
function signingKey(masterKey: string | undefined): Promise<CryptoKey> {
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
        ["sign"],
      ),
    );
  keys.set(text, derived);
  return derived;
}

async function signature(masterKey: string | undefined, fields: readonly string[]) {
  const mac = await crypto.subtle.sign(
    "HMAC",
    await signingKey(masterKey),
    new TextEncoder().encode(fields.join(SEPARATOR)),
  );
  return toBase64Url(new Uint8Array(mac).slice(0, TOKEN_SIGNATURE_BYTES));
}

/** Compares two signatures in constant time (both are the same length when well formed). */
function same(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

export async function clickToken(
  masterKey: string | undefined,
  workspaceId: Id<"ws">,
  link: ClickToken,
): Promise<string> {
  const position = String(link.position);
  const mac = await signature(masterKey, ["c", workspaceId, link.messageId, position]);
  return [link.messageId, position, mac].join(SEPARATOR);
}

export async function openToken(
  masterKey: string | undefined,
  workspaceId: Id<"ws">,
  messageId: Id<"msg">,
): Promise<string> {
  const mac = await signature(masterKey, ["o", workspaceId, messageId]);
  return [messageId, mac].join(SEPARATOR);
}

/** The click token's message and position when it is ours for this workspace; else null. */
export async function readClickToken(
  masterKey: string | undefined,
  workspaceId: Id<"ws">,
  token: string,
): Promise<ClickToken | null> {
  const [message, position, mac, ...rest] = token.split(SEPARATOR);
  if (rest.length > 0 || position === undefined || mac === undefined) return null;
  const messageId = idSchema("msg").safeParse(message);
  if (!messageId.success || !POSITION.test(position) || !SIGNATURE.test(mac)) return null;
  const expected = await signature(masterKey, ["c", workspaceId, messageId.data, position]);
  return same(expected, mac) ? { messageId: messageId.data, position: Number(position) } : null;
}

/** The open token's message when it is ours for this workspace; else null. */
export async function readOpenToken(
  masterKey: string | undefined,
  workspaceId: Id<"ws">,
  token: string,
): Promise<Id<"msg"> | null> {
  const [message, mac, ...rest] = token.split(SEPARATOR);
  if (rest.length > 0 || mac === undefined) return null;
  const messageId = idSchema("msg").safeParse(message);
  if (!messageId.success || !SIGNATURE.test(mac)) return null;
  const expected = await signature(masterKey, ["o", workspaceId, messageId.data]);
  return same(expected, mac) ? messageId.data : null;
}
