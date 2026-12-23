/** Error codes of the Mailboxes screen's actions (T-040). */
import { defineErrorCode } from "@ce/core/errors";

export const MAILBOX_HEALTH_ERRORS = Object.freeze({
  pauseNotAllowed: defineErrorCode("mailbox.pause_not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "Only the person who connected this mailbox, or a workspace admin, can pause its sends.",
  }),
  resumeNotAllowed: defineErrorCode("mailbox.resume_not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "Only the person who connected this mailbox, or a workspace admin, can resume its sends.",
  }),
});
