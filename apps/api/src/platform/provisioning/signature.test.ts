// T-015: the facade checks BuildBase webhook signatures as the SDK's
// `verifyWebhookSignature` does (CR-011 workaround). Deliveries are signed by
// @ce/testing's signer, which the SDK 1.2 verifier itself accepts
// (packages/testing/test/webhooks.test.ts), so passing here means passing there.
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { signWebhook, type SignedWebhook } from "@ce/testing/buildbase";
import { describe, expect, it } from "vitest";
import {
  checkWebhookSignature,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "../buildbase/webhook-signature.ts";

const SECRET = "fake-endpoint-secret";
const NOW_SECONDS = 1_790_000_000;

function sign(timestamp = NOW_SECONDS, secret = SECRET): Promise<SignedWebhook> {
  return signWebhook({
    secret,
    event: "workspace.created",
    data: { workspaceId: "0123456789abcdef01234567" },
    id: "evt_signature_test",
    timestamp,
  });
}

function check(
  signed: SignedWebhook,
  changes: {
    body?: string;
    signature?: string | null;
    timestamp?: string | null;
    secret?: string;
    nowSeconds?: number;
  } = {},
) {
  return checkWebhookSignature({
    body: changes.body ?? signed.body,
    signature:
      changes.signature === undefined ? signed.headers[SIGNATURE_HEADER] : changes.signature,
    timestamp:
      changes.timestamp === undefined ? signed.headers[TIMESTAMP_HEADER] : changes.timestamp,
    secret: changes.secret ?? SECRET,
    now: (changes.nowSeconds ?? NOW_SECONDS) * MS_PER_SECOND,
    maxAgeSeconds: WEBHOOK_REPLAY_WINDOW_SECONDS,
  });
}

describe("checkWebhookSignature", () => {
  it("AC-F012-4 accepts a delivery signed as BuildBase signs it, in either hex case", async () => {
    const signed = await sign();
    expect(await check(signed)).toBe("valid");
    const upper = `sha256=${(signed.headers[SIGNATURE_HEADER] ?? "").slice("sha256=".length).toUpperCase()}`;
    expect(await check(signed, { signature: upper })).toBe("valid");
  });

  it("AC-F012-4 calls a delivery without a signature or timestamp unsigned", async () => {
    const signed = await sign();
    expect(await check(signed, { signature: null })).toBe("unsigned");
    expect(await check(signed, { signature: "" })).toBe("unsigned");
    expect(await check(signed, { timestamp: null })).toBe("unsigned");
  });

  it("AC-F012-4 refuses a changed body, another secret and malformed headers", async () => {
    const signed = await sign();
    const hex = (signed.headers[SIGNATURE_HEADER] ?? "").slice("sha256=".length);
    expect(await check(signed, { body: `${signed.body} ` })).toBe("invalid");
    expect(await check(signed, { secret: "another-secret" })).toBe("invalid");
    expect(await check(signed, { secret: "" })).toBe("invalid");
    expect(await check(signed, { signature: hex })).toBe("invalid");
    expect(await check(signed, { signature: `sha256=${hex.slice(1)}` })).toBe("invalid");
    expect(await check(signed, { signature: `sha256=${"zz".repeat(32)}` })).toBe("invalid");
    expect(await check(signed, { timestamp: "12e9" })).toBe("invalid");
    // A timestamp other than the one signed does not match either.
    expect(await check(signed, { timestamp: String(NOW_SECONDS + 1) })).toBe("invalid");
  });

  it("AC-F012-4 calls a delivery signed outside WEBHOOK_REPLAY_WINDOW_SECONDS expired, either side of now", async () => {
    const window = WEBHOOK_REPLAY_WINDOW_SECONDS;
    expect(await check(await sign(NOW_SECONDS - window))).toBe("valid");
    expect(await check(await sign(NOW_SECONDS + window))).toBe("valid");
    expect(await check(await sign(NOW_SECONDS - window - 1))).toBe("expired");
    expect(await check(await sign(NOW_SECONDS + window + 1))).toBe("expired");
    // A forged old delivery is invalid, not expired: only BuildBase's own signature can be "replayed".
    expect(await check(await sign(NOW_SECONDS - window - 1, "forged"))).toBe("invalid");
  });
});
