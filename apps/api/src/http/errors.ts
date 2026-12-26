/** Error codes of the HTTP layer (AC-F003-2 registry). */
import { defineErrorCode } from "@ce/core/errors";

export const HTTP_ERRORS = Object.freeze({
  routeWithoutPermission: defineErrorCode("http.route_without_permission", {
    kind: "permanent",
    status: 500,
    description: "A route was registered without a permission or public.",
  }),
  duplicateRoute: defineErrorCode("http.duplicate_route", {
    kind: "permanent",
    status: 500,
    description: "A route was registered twice.",
  }),
  idempotencyKeyReused: defineErrorCode("idempotency.key_reused", {
    kind: "permanent",
    status: 422,
    description:
      "This Idempotency-Key was already used with another route or body; send a new key for a new request.",
  }),
  idempotencyInProgress: defineErrorCode("idempotency.in_progress", {
    kind: "retryable",
    status: 409,
    description: "A request with this Idempotency-Key is still running; try again in a moment.",
  }),
  idempotencyUnanswered: defineErrorCode("idempotency.unanswered", {
    kind: "permanent",
    status: 409,
    description:
      "The request with this Idempotency-Key stopped before it answered, so it may or may not have been carried out. Look whether the record exists, then send a new key.",
  }),
  notConfigured: defineErrorCode("config.not_configured", {
    kind: "permanent",
    status: 503,
    description: "This deployment is not configured yet.",
  }),
});
