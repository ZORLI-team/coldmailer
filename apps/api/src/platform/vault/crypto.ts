/**
 * AES-256-GCM through Web Crypto (AC-F008-1). Every ciphertext is bound to
 * where it belongs with additional authenticated data, so a row copied to
 * another account or name fails to decrypt instead of answering the wrong secret.
 */

/** AES-256: 32-byte keys. A cryptographic parameter, not a policy. */
export const KEY_BYTES = 32;
/** The 96-bit nonce AES-GCM is specified for. */
const IV_BYTES = 12;
const ALGORITHM = "AES-GCM";

export interface Sealed {
  /** Base64 ciphertext with its authentication tag. */
  ciphertext: string;
  /** Base64 nonce, fresh for every encryption. */
  iv: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

/** Decodes standard base64, or answers null when `text` is not base64. */
export function fromBase64(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) return null;
  const binary = atob(text);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** Imports 32 raw bytes as a non-extractable AES-256-GCM key. */
export function importAesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
}

export async function seal(
  key: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
  context: string,
): Promise<Sealed> {
  const iv = randomBytes(IV_BYTES);
  const sealed = await crypto.subtle.encrypt(
    { name: ALGORITHM, iv, additionalData: encoder.encode(context) },
    key,
    plaintext,
  );
  return { ciphertext: toBase64(new Uint8Array(sealed)), iv: toBase64(iv) };
}

/** The plaintext, or null when the key, the context or the bytes are wrong. */
export async function open(
  key: CryptoKey,
  sealed: Sealed,
  context: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const ciphertext = fromBase64(sealed.ciphertext);
  const iv = fromBase64(sealed.iv);
  if (ciphertext === null || iv === null || iv.length !== IV_BYTES) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: ALGORITHM, iv: new Uint8Array(iv), additionalData: encoder.encode(context) },
      key,
      new Uint8Array(ciphertext),
    );
    return new Uint8Array(plain);
  } catch {
    // Web Crypto reports a failed tag check as an OperationError; the caller names the cause.
    return null;
  }
}

export function encodeText(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(text));
}

/** UTF-8 text, or null for bytes that are not valid UTF-8. */
export function decodeText(bytes: Uint8Array): string | null {
  try {
    return decoder.decode(bytes);
  } catch {
    // An invalid sequence only follows a forged or corrupted ciphertext; the caller reports it.
    return null;
  }
}
