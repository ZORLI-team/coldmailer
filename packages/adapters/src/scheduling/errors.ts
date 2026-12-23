/** Failures of the scheduling adapters (CR-158). */
import { AppError, defineErrorCode } from "@ce/core/errors";

export const SCHEDULING_ERRORS = Object.freeze({
  unreadable: defineErrorCode("booking.unreadable", {
    kind: "permanent",
    status: 400,
    description:
      "The delivery is signed, but it is not in the scheduling tool's own format. Remove any custom payload template from the webhook.",
  }),
  tokenRefused: defineErrorCode("booking.token_refused", {
    kind: "permanent",
    status: 422,
    description: "Calendly did not accept the token. Make a new one and paste it here.",
  }),
  tokenScopes: defineErrorCode("booking.token_scopes", {
    kind: "permanent",
    status: 422,
    description:
      "The Calendly token may not do this. Make one with the scopes users:read, scheduled_events:read and webhooks:write.",
  }),
  subscribeRefused: defineErrorCode("booking.subscribe_refused", {
    kind: "permanent",
    status: 422,
    description: "Calendly refused to send its bookings here.",
  }),
  unavailable: defineErrorCode("booking.calendly_unavailable", {
    kind: "retryable",
    status: 503,
    description: "Calendly is not answering. Try again in a few minutes.",
  }),
});

export function unreadable(provider: string): never {
  throw new AppError(SCHEDULING_ERRORS.unreadable, { details: { provider } });
}
