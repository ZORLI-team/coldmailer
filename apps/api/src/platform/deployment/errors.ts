/** Error codes of the deployment checks (T-087); each names what to fix. */
import { defineErrorCode } from "@ce/core/errors";

export const DEPLOYMENT_ERRORS = Object.freeze({
  originUnknown: defineErrorCode("deployment.origin_unknown", {
    kind: "permanent",
    status: 422,
    description:
      "The request named no app address (no Origin header), so it cannot be checked. Run the test from the app.",
  }),
  originNotAllowed: defineErrorCode("deployment.origin_not_allowed", {
    kind: "permanent",
    status: 422,
    description:
      "The API does not answer browsers on this app address. Add it to the app addresses, or leave the list empty to use the default.",
  }),
  webhookSecretMissing: defineErrorCode("deployment.webhook_secret_missing", {
    kind: "permanent",
    status: 409,
    description:
      "No webhook signing secret is saved, so BuildBase's workspace and member changes are refused. Copy it from the BuildBase console and save it.",
  }),
  webhookSignatureFailed: defineErrorCode("deployment.webhook_signature_failed", {
    kind: "permanent",
    status: 500,
    description:
      "A delivery signed with the saved secret did not pass the webhook's signature check. Save the secret again.",
  }),
  gatewayNotSet: defineErrorCode("deployment.gateway_not_set", {
    kind: "permanent",
    status: 409,
    description:
      "No AI Gateway is named, so calls to outside model providers are not carried or logged by it. Name it on Settings: models.",
  }),
});
