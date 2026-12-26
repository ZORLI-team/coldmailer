/** Base64url, as the Gmail API carries raw messages and JWTs carry their parts. */

export { toBase64Url } from "@ce/core/base64";

/** Base64url (or plain base64) text as bytes; null when it is not base64. */
export function fromBase64Url(text: string): Uint8Array | null {
  const normal = text.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normal)) return null;
  try {
    const binary = atob(normal.padEnd(Math.ceil(normal.length / 4) * 4, "="));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export const textBytes = (text: string): Uint8Array => new TextEncoder().encode(text);
