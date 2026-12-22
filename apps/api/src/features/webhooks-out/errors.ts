/** Error codes of outgoing webhooks (F-048). */
import { defineErrorCode } from "@ce/core/errors";

export const WEBHOOK_ERRORS = Object.freeze({
  invalidUrl: defineErrorCode("webhook.invalid_url", {
    kind: "permanent",
    status: 400,
    description:
      "The endpoint must be an https address with a hostname, such as https://hooks.example.com/email-events.",
  }),
  unknownEvent: defineErrorCode("webhook.unknown_event", {
    kind: "permanent",
    status: 400,
    description: "Pick the events from the list this API offers.",
  }),
  limitReached: defineErrorCode("webhook.limit_reached", {
    kind: "permanent",
    status: 422,
    description:
      "This workspace holds the most webhook endpoints it may. Remove one it no longer uses.",
  }),
  notFound: defineErrorCode("webhook.not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such webhook endpoint or delivery.",
  }),
  endpointDisabled: defineErrorCode("webhook.endpoint_disabled", {
    kind: "permanent",
    status: 409,
    description: "The endpoint is turned off. Turn it on before sending to it.",
  }),
});
