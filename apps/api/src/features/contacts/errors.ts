/** Contact finding's error codes (F-039). */
import { defineErrorCode } from "@ce/core/errors";

export const CONTACT_ERRORS = Object.freeze({
  companyNotFound: defineErrorCode("contacts.company_not_found", {
    kind: "permanent",
    status: 404,
    description: "The workspace has no company with that id.",
  }),
  notFound: defineErrorCode("contacts.not_found", {
    kind: "permanent",
    status: 404,
    description: "The workspace has no contact with that id.",
  }),
  invalidAddress: defineErrorCode("contacts.invalid_address", {
    kind: "permanent",
    status: 422,
    description: "That is not an email address.",
  }),
  addressTaken: defineErrorCode("contacts.address_taken", {
    kind: "permanent",
    status: 409,
    description: "Another contact in this workspace already has that address.",
  }),
  beingEmailed: defineErrorCode("contacts.being_emailed", {
    kind: "permanent",
    status: 409,
    description:
      "A sequence is emailing this person at their current address. Stop it for them first, then change the address.",
  }),
  closed: defineErrorCode("contacts.closed", {
    kind: "permanent",
    status: 409,
    description: "This person said they are not interested, so they are not emailed again.",
  }),
});
