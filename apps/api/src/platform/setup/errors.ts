/** Error codes of first-run setup (F-009). */
import { defineErrorCode } from "@ce/core/errors";

export const SETUP_ERRORS = Object.freeze({
  required: defineErrorCode("setup.required", {
    kind: "permanent",
    status: 503,
    description:
      "This instance is not set up yet. Open the setup page, enter the setup token and add your BuildBase details.",
  }),
  tokenNotConfigured: defineErrorCode("setup.token_not_configured", {
    kind: "permanent",
    status: 503,
    description:
      "SETUP_TOKEN is not set on this Worker. Add it as a secret in the Cloudflare dashboard, then try again.",
  }),
  invalidToken: defineErrorCode("setup.invalid_token", {
    kind: "permanent",
    status: 401,
    description: "The setup token is wrong. Copy it again from the Worker's SETUP_TOKEN secret.",
  }),
  tokenRetired: defineErrorCode("setup.token_retired", {
    kind: "permanent",
    status: 403,
    description:
      "The setup token stopped working when the first admin signed in. Sign in as an instance admin to change setup.",
  }),
  notInstanceAdmin: defineErrorCode("setup.not_instance_admin", {
    kind: "permanent",
    status: 403,
    description: "Only an instance admin can change setup.",
  }),
  credentialsRefused: defineErrorCode("setup.credentials_refused", {
    kind: "permanent",
    status: 422,
    description:
      "BuildBase refused these details. Check the fields named in the error against the BuildBase console, then try again.",
  }),
});
