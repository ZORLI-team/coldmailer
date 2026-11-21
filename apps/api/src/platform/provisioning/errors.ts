/** Error codes of BuildBase's webhooks and workspace provisioning (F-012). */
import { defineErrorCode } from "@ce/core/errors";

export const PROVISIONING_ERRORS = Object.freeze({
  unsigned: defineErrorCode("webhook.unsigned", {
    kind: "permanent",
    status: 401,
    description: "The webhook has no signature or timestamp, so it was not accepted.",
  }),
  signatureInvalid: defineErrorCode("webhook.signature_invalid", {
    kind: "permanent",
    status: 401,
    description: "The webhook's signature does not match its body and the signing secret.",
  }),
  expired: defineErrorCode("webhook.expired", {
    kind: "permanent",
    status: 401,
    description: "The webhook was signed too long ago, so it may be a replay. It was not accepted.",
  }),
  notConfigured: defineErrorCode("webhook.not_configured", {
    kind: "retryable",
    status: 503,
    description:
      "No BuildBase webhook signing secret is saved. An instance admin should save the one the BuildBase console shows.",
  }),
  invalidPayload: defineErrorCode("webhook.invalid_payload", {
    kind: "permanent",
    status: 400,
    description: "The webhook is signed, but its body does not name what the event needs.",
  }),
});
