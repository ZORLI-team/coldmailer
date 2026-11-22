/** Error codes of suppression and unsubscribe (F-023). */
import { defineErrorCode } from "@ce/core/errors";

export const SUPPRESSION_ERRORS = Object.freeze({
  suppressed: defineErrorCode("suppression.suppressed", {
    kind: "permanent",
    status: 422,
    description:
      "This address asked not to be emailed again, or bounced, so nobody in any workspace may send to it.",
  }),
});
