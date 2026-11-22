/** Error codes of API keys (F-048). */
import { defineErrorCode } from "@ce/core/errors";

export const API_KEY_ERRORS = Object.freeze({
  invalid: defineErrorCode("api_key.invalid", {
    kind: "permanent",
    status: 401,
    description:
      "The API key is not valid, or it was revoked. Make a new one under Settings, Developers.",
  }),
  unknownRole: defineErrorCode("api_key.unknown_role", {
    kind: "permanent",
    status: 400,
    description: "Pick one of the roles this workspace defines.",
  }),
  limitReached: defineErrorCode("api_key.limit_reached", {
    kind: "permanent",
    status: 422,
    description: "This workspace holds the most API keys it may. Revoke one it no longer uses.",
  }),
  notFound: defineErrorCode("api_key.not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such API key.",
  }),
  signInRequired: defineErrorCode("api_key.sign_in_required", {
    kind: "permanent",
    status: 403,
    description:
      "API keys cannot do this: it needs a person who signed in recently. Do it in the app instead.",
  }),
});
