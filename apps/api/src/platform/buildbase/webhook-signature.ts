/**
 * BuildBase webhook signatures, checked as `verifyWebhookSignature` in
 * `@buildbase/sdk` 1.2 checks them: `x-buildbase-signature` is
 * `sha256=<hex HMAC-SHA256 over "<x-buildbase-timestamp>.<raw body>">` with
 * the endpoint's signing secret, and the timestamp (Unix seconds) must be
 * within the replay window of now, either side.
 *
 * The SDK's verifier is only in its root entry, which lint keeps out of
 * `apps/api` until CR-011 is answered, so the facade does the same with Web
 * Crypto. `crypto.subtle.verify` compares in constant time. Compatibility is
 * shown by tests that send deliveries signed by `@ce/testing`'s signer, which
 * the SDK's own verifier accepts (packages/testing/test/webhooks.test.ts).
 */

export const SIGNATURE_HEADER = "x-buildbase-signature";
export const TIMESTAMP_HEADER = "x-buildbase-timestamp";
export const EVENT_ID_HEADER = "x-buildbase-event-id";

const SIGNATURE_PREFIX = "sha256=";
const HEX_PAIR = /^(?:[0-9a-fA-F]{2})+$/;
const UNIX_SECONDS = /^\d+$/;
const MS_PER_SECOND = 1000;
const HEX_RADIX = 16;
const HEX_PAIR_LENGTH = 2;

export interface WebhookSignatureInput {
  /** The raw request body, exactly as received. */
  body: string;
  signature: string | null | undefined;
  timestamp: string | null | undefined;
  secret: string;
  /** Milliseconds since the epoch. */
  now: number;
  /** How far the timestamp may be from now. */
  maxAgeSeconds: number;
}

/**
 * `valid`; `unsigned` (no signature or timestamp); `invalid` (a malformed
 * header, or a signature that does not match); `expired` (signed outside the
 * replay window, so possibly replayed).
 */
export type WebhookSignatureCheck = "valid" | "unsigned" | "invalid" | "expired";

function bytesOfHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!HEX_PAIR.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / HEX_PAIR_LENGTH);
  for (let index = 0; index < bytes.length; index += 1)
    bytes[index] = Number.parseInt(
      hex.slice(index * HEX_PAIR_LENGTH, (index + 1) * HEX_PAIR_LENGTH),
      HEX_RADIX,
    );
  return bytes;
}

export async function checkWebhookSignature(
  input: WebhookSignatureInput,
): Promise<WebhookSignatureCheck> {
  const { body, signature, timestamp, secret } = input;
  if (!signature || !timestamp) return "unsigned";
  if (!signature.startsWith(SIGNATURE_PREFIX) || !UNIX_SECONDS.test(timestamp)) return "invalid";
  const expected = bytesOfHex(signature.slice(SIGNATURE_PREFIX.length));
  if (expected === null || secret.length === 0) return "invalid";
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const matches = await crypto.subtle.verify(
    "HMAC",
    key,
    expected,
    encoder.encode(`${timestamp}.${body}`),
  );
  if (!matches) return "invalid";
  const age = Math.abs(Math.floor(input.now / MS_PER_SECOND) - Number(timestamp));
  return age > input.maxAgeSeconds ? "expired" : "valid";
}
