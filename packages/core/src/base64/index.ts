/**
 * `@ce/core/base64`: bytes as base64, and as base64url without padding, the
 * form tokens and cursors take in an address (CR-208).
 */

/** What browsers and Workers both have; this package names no host's types. */
interface Base64Host {
  atob(text: string): string;
  btoa(text: string): string;
}
const host = (): Base64Host => globalThis as unknown as Base64Host;

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return host().btoa(binary);
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The bytes of unpadded base64url text, or null when it is anything else. */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const standard = text.replace(/-/g, "+").replace(/_/g, "/");
  try {
    const binary = host().atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}
