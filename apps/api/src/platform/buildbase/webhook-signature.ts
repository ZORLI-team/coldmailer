/**
 * BuildBase webhook signatures, checked with the SDK's own
 * `verifyWebhookSignature` (`@buildbase/sdk` 1.2, CR-011, CR-116):
 * `x-buildbase-signature` is `sha256=<hex HMAC-SHA256 over
 * "<x-buildbase-timestamp>.<raw body>">` with the endpoint's signing secret.
 *
 * The SDK answers only true or false and reads the clock itself, so the
 * facade keeps what the receivers need around it: which of `unsigned`,
 * `invalid` and `expired` a refusal is, and the replay window measured from
 * the caller's clock (the SDK's own age check is turned off with
 * `maxAgeSeconds: 0`). The SDK compares in constant time and runs on Workers
 * (pure JavaScript, no Node built-ins).
 */
import { verifyWebhookSignature } from "@buildbase/sdk";
import { MS_PER_SECOND } from "@ce/core/time";

export const SIGNATURE_HEADER = "x-buildbase-signature";
export const TIMESTAMP_HEADER = "x-buildbase-timestamp";

const SIGNATURE_PREFIX = "sha256=";
const HEX_PAIRS = /^(?:[0-9a-fA-F]{2})+$/;
const UNIX_SECONDS = /^\d+$/;
/** The SDK skips its own age check at 0; the window is checked here, on the caller's clock. */
const SDK_AGE_CHECK_OFF = 0;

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

function check(input: WebhookSignatureInput): WebhookSignatureCheck {
  const { body, signature, timestamp, secret } = input;
  if (!signature || !timestamp) return "unsigned";
  if (!signature.startsWith(SIGNATURE_PREFIX) || !UNIX_SECONDS.test(timestamp)) return "invalid";
  if (!HEX_PAIRS.test(signature.slice(SIGNATURE_PREFIX.length)) || secret.length === 0)
    return "invalid";
  const matches = verifyWebhookSignature({
    body,
    signature,
    timestamp,
    secret,
    maxAgeSeconds: SDK_AGE_CHECK_OFF,
  });
  if (!matches) return "invalid";
  const age = Math.abs(Math.floor(input.now / MS_PER_SECOND) - Number(timestamp));
  return age > input.maxAgeSeconds ? "expired" : "valid";
}

/** Kept asynchronous for its callers; the SDK's check itself is synchronous. */
export function checkWebhookSignature(
  input: WebhookSignatureInput,
): Promise<WebhookSignatureCheck> {
  return Promise.resolve(check(input));
}
