/** Error codes of the event explorer API (F-006). */
import { defineErrorCode } from "@ce/core/errors";

export const EVENT_EXPLORER_ERRORS = Object.freeze({
  alreadyReplayed: defineErrorCode("dead_letter.already_replayed", {
    kind: "permanent",
    status: 409,
    description: "This dead letter was already replayed; it comes back if the handler fails again.",
  }),
});
