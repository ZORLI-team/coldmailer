/** Error codes of machine-versus-person classification (F-047). */
import { defineErrorCode } from "@ce/core/errors";

export const CLASSIFY_ERRORS = Object.freeze({
  messageNotFound: defineErrorCode("tracking.message_not_found", {
    kind: "permanent",
    status: 404,
    description: "No message the member may see has this id.",
  }),
});
