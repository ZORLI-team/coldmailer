/** Error codes of the event explorer API (F-006). */
import { defineErrorCode } from "@ce/core/errors";

export const EVENT_EXPLORER_ERRORS = Object.freeze({
  archiveNotFound: defineErrorCode("event_archive.not_found", {
    kind: "permanent",
    status: 404,
    description:
      "This workspace has no such file of older events; they are kept EVENT_RETENTION_DAYS.",
  }),
  alreadyReplayed: defineErrorCode("dead_letter.already_replayed", {
    kind: "permanent",
    status: 409,
    description: "This dead letter was already replayed; it comes back if the handler fails again.",
  }),
});
