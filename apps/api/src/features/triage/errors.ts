/** Error codes of triage (F-027). */
import { defineErrorCode } from "@ce/core/errors";

export const TRIAGE_ERRORS = Object.freeze({
  messageMissing: defineErrorCode("triage.message_missing", {
    kind: "permanent",
    status: 404,
    description: "The stored message to triage is no longer in the workspace.",
  }),
  rawMissing: defineErrorCode("triage.raw_missing", {
    kind: "retryable",
    status: 503,
    description: "The stored copy of the message could not be read just now; it is tried again.",
  }),
  unreadable: defineErrorCode("triage.unreadable", {
    kind: "permanent",
    status: 422,
    description: "The stored copy of the message could not be parsed; a person should look at it.",
  }),
});
