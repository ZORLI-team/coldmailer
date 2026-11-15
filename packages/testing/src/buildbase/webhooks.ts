/**
 * Signs webhook deliveries the way BuildBase does, so the SDK's
 * `verifyWebhookSignature` and `parseWebhookEvent` accept them: the body is
 * `{ id, event, timestamp, data }`, and `x-buildbase-signature` is
 * `sha256=<hex HMAC-SHA256 over "<timestamp>.<body>">`. Web Crypto only, so it
 * runs in Node and in workerd.
 */

export interface SignedWebhook {
  /** The raw body, exactly as signed. */
  body: string;
  headers: Record<string, string>;
}

export interface SignWebhookInput {
  secret: string;
  /** A `domain.action` name from the SDK's WEBHOOK_EVENTS, such as `workspace.member_added`. */
  event: string;
  data: unknown;
  /** The delivery id (`evt_...`), the same on every retry. */
  id: string;
  /** Unix seconds. */
  timestamp: number;
}

export async function signWebhook(input: SignWebhookInput): Promise<SignedWebhook> {
  const timestamp = String(input.timestamp);
  const body = JSON.stringify({
    id: input.id,
    event: input.event,
    timestamp: input.timestamp,
    data: input.data,
  });
  const signature = await hmacSha256Hex(input.secret, `${timestamp}.${body}`);
  return {
    body,
    headers: {
      "content-type": "application/json",
      "x-buildbase-signature": `sha256=${signature}`,
      "x-buildbase-timestamp": timestamp,
      "x-buildbase-event": input.event,
      "x-buildbase-event-id": input.id,
    },
  };
}

/** Where a delivery goes: a URL, or a fetch-like function (a Worker's `fetch`, a Hono app's `request`). */
export type WebhookTarget = string | ((request: Request) => Promise<Response> | Response);

/** POSTs a signed delivery to `url` through `target`, answering the receiver's response. */
export async function deliverWebhook(
  target: WebhookTarget,
  signed: SignedWebhook,
  url = "http://api.fake/webhooks/buildbase",
): Promise<Response> {
  const request = new Request(typeof target === "string" ? target : url, {
    method: "POST",
    headers: signed.headers,
    body: signed.body,
  });
  return typeof target === "string" ? fetch(request) : target(request);
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
