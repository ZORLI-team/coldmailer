/** Error codes of the site signals a workspace defines (CR-180). */
import { defineErrorCode } from "@ce/core/errors";

export const OWN_SIGNAL_ERRORS = Object.freeze({
  notFound: defineErrorCode("site_signal.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such site signal in use in this workspace.",
  }),
  unknown: defineErrorCode("site_signal.unknown", {
    kind: "permanent",
    status: 422,
    description:
      "A site signal named is not one of this workspace's own in use; it may have been removed.",
  }),
  nameTaken: defineErrorCode("site_signal.name_taken", {
    kind: "permanent",
    status: 409,
    description: "Another site signal of this workspace already has this name.",
  }),
  tooMany: defineErrorCode("site_signal.too_many", {
    kind: "permanent",
    status: 422,
    description: "The workspace has as many site signals of its own as it may (OWN_SIGNALS_MAX).",
  }),
  invalidTerms: defineErrorCode("site_signal.invalid_terms", {
    kind: "permanent",
    status: 422,
    description:
      "A site signal needs 1 to OWN_SIGNAL_TERMS_MAX words and addresses, together. An address is a domain alone, such as `example.com`, without a path.",
  }),
  inUse: defineErrorCode("site_signal.in_use", {
    kind: "permanent",
    status: 409,
    description: "A persona in use has a rule on this site signal; take it out of them first.",
  }),
});
