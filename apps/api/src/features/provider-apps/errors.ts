/** Error codes of provider apps (F-017). */
import { defineErrorCode } from "@ce/core/errors";

export const PROVIDER_APP_ERRORS = Object.freeze({
  nameTaken: defineErrorCode("provider_app.name_taken", {
    kind: "permanent",
    status: 409,
    description: "Another provider app here has this name. Pick a name members can tell apart.",
  }),
  limitReached: defineErrorCode("provider_app.limit_reached", {
    kind: "permanent",
    status: 422,
    description:
      "This workspace (or the instance) holds the most provider apps it may. Edit one you no longer use instead of adding another.",
  }),
  invalidFields: defineErrorCode("provider_app.invalid_fields", {
    kind: "permanent",
    status: 400,
    description: "These details do not fit this kind of provider app.",
  }),
});
