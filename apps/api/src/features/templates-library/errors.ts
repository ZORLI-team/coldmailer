/** Error codes of the shared template library (F-035). */
import { defineErrorCode } from "@ce/core/errors";

export const TEMPLATE_LIBRARY_ERRORS = Object.freeze({
  notFound: defineErrorCode("template_library.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such template in the library; list the templates and pick another.",
  }),
  templateInvalid: defineErrorCode("template_library.template_invalid", {
    kind: "permanent",
    status: 422,
    description:
      "This template cannot be copied: some of its fields are missing or out of range. An instance admin should fix it in BuildBase.",
  }),
});
