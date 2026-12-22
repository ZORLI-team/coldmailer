/** HMAC-SHA256 checks of signed deliveries; `crypto.subtle.verify` compares in constant time. */
const HEX_SHA256 = /^[0-9a-f]{64}$/i;
const HEX_RADIX = 16;

function bytesOf(hex: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, HEX_RADIX));
}

/** Whether `hex` is the HMAC-SHA256 of `text` under `secret`. */
export async function hmacMatches(secret: string, text: string, hex: string): Promise<boolean> {
  if (secret === "" || !HEX_SHA256.test(hex)) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, bytesOf(hex), encoder.encode(text));
}
