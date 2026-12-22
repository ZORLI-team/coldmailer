/** Contact finding's error codes (F-039). */
import { defineErrorCode } from "@ce/core/errors";

export const CONTACT_ERRORS = Object.freeze({
  companyNotFound: defineErrorCode("contacts.company_not_found", {
    kind: "permanent",
    status: 404,
    description: "The workspace has no company with that id.",
  }),
  closed: defineErrorCode("contacts.closed", {
    kind: "permanent",
    status: 409,
    description: "This person said they are not interested, so they are not emailed again.",
  }),
});
