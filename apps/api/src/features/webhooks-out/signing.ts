/**
 * How a delivery is signed (AC-F048-1). Each endpoint has its own secret
 * (`whsec_` and 32 random bytes, base64url), kept in the workspace's vault.
 * A delivery carries the event id, the event type, the delivery id, the
 * time it was signed (Unix seconds) and `v1=` the hex HMAC-SHA256 of
 * `<timestamp>.<body>` under the secret. Receivers recompute it and refuse
 * old timestamps.
 */
export const SECRET_PREFIX = "whsec_";
const SECRET_BYTES = 32;
const MS_PER_SECOND = 1000;

export const WEBHOOK_HEADERS = Object.freeze({
  // Identifiers, not the brand: receivers check these names, so they never follow a rebrand (CR-120).
  eventId: "Coldmailer-Event-Id",
  eventType: "Coldmailer-Event-Type",
  deliveryId: "Coldmailer-Delivery-Id",
  timestamp: "Coldmailer-Timestamp",
  signature: "Coldmailer-Signature",
});

export const SIGNATURE_VERSION = "v1";

function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A new signing secret. */
export function newSigningSecret(): string {
  return `${SECRET_PREFIX}${base64Url(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))}`;
}

/** The hex HMAC-SHA256 of `<timestamp>.<body>` under `secret`. */
export async function signatureOf(secret: string, timestamp: number, body: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${String(timestamp)}.${body}`),
  );
  return hex(signed);
}

export interface Signed {
  eventId: string;
  eventType: string;
  deliveryId: string;
  body: string;
}

/** The headers of one attempt, signed at `now` (milliseconds). */
export async function signedHeaders(secret: string, delivery: Signed, now: number) {
  const timestamp = Math.floor(now / MS_PER_SECOND);
  const signature = await signatureOf(secret, timestamp, delivery.body);
  return {
    "Content-Type": "application/json",
    [WEBHOOK_HEADERS.eventId]: delivery.eventId,
    [WEBHOOK_HEADERS.eventType]: delivery.eventType,
    [WEBHOOK_HEADERS.deliveryId]: delivery.deliveryId,
    [WEBHOOK_HEADERS.timestamp]: String(timestamp),
    [WEBHOOK_HEADERS.signature]: `${SIGNATURE_VERSION}=${signature}`,
  };
}
