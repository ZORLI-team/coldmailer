/** Error codes of templates, signatures and the content lint (F-024). */
import { defineErrorCode } from "../errors/index.ts";

export const TEMPLATE_ERRORS = Object.freeze({
  invalid: defineErrorCode("template.invalid", {
    kind: "permanent",
    status: 422,
    description:
      "The template has a slot that cannot be read: write slots as {{name}}, {{name?}}, {{ai:name}} or {{ai:name?}}.",
  }),
  slotEmpty: defineErrorCode("template.slot_empty", {
    kind: "permanent",
    status: 422,
    description: "A required slot of the template has no value, so the message was not rendered.",
  }),
  mergeTagEmpty: defineErrorCode("template.merge_tag_empty", {
    kind: "permanent",
    status: 422,
    description:
      "The email, its footer or its signature uses a company or mailbox tag that has no value; fill it in Company details or the mailbox's sender details.",
  }),
  lintFailed: defineErrorCode("template.lint_failed", {
    kind: "permanent",
    status: 422,
    description:
      "The first email is longer, or has more links, than the workspace allows; shorten it and try again.",
  }),
});
