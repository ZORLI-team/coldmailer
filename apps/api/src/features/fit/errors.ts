/** Error codes of fit scoring (F-038). */
import { defineErrorCode } from "@ce/core/errors";

export const FIT_ERRORS = Object.freeze({
  notFound: defineErrorCode("fit.not_found", {
    kind: "permanent",
    status: 404,
    description: "This company has no fit score in this workspace yet.",
  }),
  notRejected: defineErrorCode("fit.not_rejected", {
    kind: "permanent",
    status: 409,
    description: "Only a rejected company can be moved back; this one is not rejected.",
  }),
});
