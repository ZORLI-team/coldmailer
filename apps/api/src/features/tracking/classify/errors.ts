/** Error codes of machine-versus-person classification (F-047). */
import { defineErrorCode } from "@ce/core/errors";

export const CLASSIFY_ERRORS = Object.freeze({
  messageNotFound: defineErrorCode("tracking.message_not_found", {
    kind: "permanent",
    status: 404,
    description: "No message the member may see has this id.",
  }),
  burstOpen: defineErrorCode("tracking.click_burst_open", {
    kind: "retryable",
    status: 409,
    description:
      "A click is labelled once TRACKING_CLICK_BURST_SECONDS have passed, so a scanner's later clicks can still make it Machine.",
  }),
});
