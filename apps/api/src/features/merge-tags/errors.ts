/** Error codes of the mailboxes' sender details (CR-164). */
import { defineErrorCode } from "@ce/core/errors";

export const MERGE_TAG_ERRORS = Object.freeze({
  notAllowed: defineErrorCode("sender_details.not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "A mailbox's sender details are changed by the person who connected it, or by an Owner or Admin.",
  }),
});
