/** Error codes of reply drafting (F-029). */
import { defineErrorCode } from "@ce/core/errors";

export const DRAFTING_ERRORS = Object.freeze({
  threadMissing: defineErrorCode("drafting.thread_missing", {
    kind: "permanent",
    status: 404,
    description: "The thread, message or mailbox a draft answers is no longer in the workspace.",
  }),
  draftNotFound: defineErrorCode("drafting.draft_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such draft in the workspace.",
  }),
  notRewritable: defineErrorCode("drafting.not_rewritable", {
    kind: "permanent",
    status: 409,
    description:
      "Only a draft that waits for input or approval can be rewritten; this one was approved, sent or discarded.",
  }),
  versionChanged: defineErrorCode("drafting.version_changed", {
    kind: "permanent",
    status: 409,
    description: "The draft changed while it was being rewritten; open it again and retry.",
  }),
});
