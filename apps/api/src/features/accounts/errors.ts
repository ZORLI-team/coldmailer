/** Error codes of account memory (CR-124). */
import { defineErrorCode } from "@ce/core/errors";

export const ACCOUNT_ERRORS = Object.freeze({
  commitmentNotFound: defineErrorCode("account.commitment_not_found", {
    kind: "permanent",
    status: 404,
    description:
      "There is no such commitment on this company, or it is in a mailbox you may not read.",
  }),
  noteNotFound: defineErrorCode("account.note_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such note on this company.",
  }),
  noteChanged: defineErrorCode("account.note_changed", {
    kind: "permanent",
    status: 409,
    description:
      "Someone saved the note since you opened it. Read it again and make your change there.",
  }),
  relationshipNotFound: defineErrorCode("account.relationship_not_found", {
    kind: "permanent",
    status: 404,
    description:
      "There is no such relationship on this company, or it is in a mailbox you may not read.",
  }),
  relationshipExists: defineErrorCode("account.relationship_exists", {
    kind: "permanent",
    status: 409,
    description: "These two people already have this relationship.",
  }),
  introductionNotFound: defineErrorCode("account.introduction_not_found", {
    kind: "permanent",
    status: 404,
    description:
      "No one at this company was introduced by that name by that person, or it was read in a mailbox you may not read.",
  }),
  suggestionNotFound: defineErrorCode("account.suggestion_not_found", {
    kind: "permanent",
    status: 404,
    description:
      "There is no such suggested commitment on this company, or it was read in a mailbox you may not read.",
  }),
  suggestionDecided: defineErrorCode("account.suggestion_decided", {
    kind: "permanent",
    status: 409,
    description: "Someone already kept or dismissed this suggestion.",
  }),
  timelineCursorInvalid: defineErrorCode("account.timeline_cursor_invalid", {
    kind: "permanent",
    status: 400,
    description: "The cursor is not one a timeline page gave. Start from the first page.",
  }),
  notAtCompany: defineErrorCode("account.contact_not_at_company", {
    kind: "permanent",
    status: 422,
    description:
      "Both people must be at this company, and a person cannot be related to themselves.",
  }),
});
