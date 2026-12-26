/** Error codes of attributes (CR-127). */
import { defineErrorCode } from "@ce/core/errors";

export const ATTRIBUTE_ERRORS = Object.freeze({
  notFound: defineErrorCode("attribute.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such attribute in this workspace.",
  }),
  keyTaken: defineErrorCode("attribute.key_taken", {
    kind: "permanent",
    status: 409,
    description: "Another attribute for the same kind of record already has this key.",
  }),
  keyArchived: defineErrorCode("attribute.key_archived", {
    kind: "permanent",
    status: 409,
    description: "An archived attribute has this key. Restore it, or pick another key.",
  }),
  tooMany: defineErrorCode("attribute.too_many", {
    kind: "permanent",
    status: 422,
    description: "The workspace has defined as many attributes as it may (ATTRIBUTES_MAX).",
  }),
  invalidDefinition: defineErrorCode("attribute.invalid_definition", {
    kind: "permanent",
    status: 422,
    description:
      "A choice attribute needs at least one choice, each different; other types take none.",
  }),
  archived: defineErrorCode("attribute.archived", {
    kind: "permanent",
    status: 409,
    description: "The attribute is archived. Restore it before setting its values.",
  }),
  wrongTarget: defineErrorCode("attribute.wrong_target", {
    kind: "permanent",
    status: 422,
    description: "The attribute applies to another kind of record.",
  }),
  invalidValue: defineErrorCode("attribute.invalid_value", {
    kind: "permanent",
    status: 422,
    description:
      "The value does not fit the attribute's type: text, a number, yes or no, or one of its choices.",
  }),
  entityNotFound: defineErrorCode("attribute.entity_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such company or contact in this workspace.",
  }),
  memberNotFound: defineErrorCode("attribute.member_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such member in this workspace (CR-128).",
  }),
  notYours: defineErrorCode("attribute.member_not_you", {
    kind: "permanent",
    status: 403,
    description:
      "You may set your own member attributes. Another member's need `settings.update` (Owners and Admins).",
  }),
});
