/**
 * The digests the API writes down (CR-228): SHA-256 in hex, and a comparison
 * that takes the same time whatever differs. Base64 is in `@ce/core/base64`.
 */

/** Bytes in lower-case hex. */
export function hexOf(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 of a text (as UTF-8) or of bytes, in lower-case hex. */
export async function sha256Hex(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  return hexOf(await crypto.subtle.digest("SHA-256", bytes));
}

/** Whether two hashes or signatures are equal, in constant time. */
export function sameDigest(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}
