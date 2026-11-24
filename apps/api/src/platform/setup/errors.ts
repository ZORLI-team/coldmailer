/** Error codes of first-run setup (F-009). */
import { defineErrorCode } from "@ce/core/errors";

export const SETUP_ERRORS = Object.freeze({
  required: defineErrorCode("setup.required", {
    kind: "permanent",
    status: 503,
    description:
      "This instance is not set up yet. Open the setup page, enter the setup code from the API Worker's logs and add your BuildBase details.",
  }),
  tokenNotConfigured: defineErrorCode("setup.token_not_configured", {
    kind: "permanent",
    status: 503,
    description:
      "No setup code has been issued yet. Reload the setup page: the API then writes a setup code to its Worker logs (or set the SETUP_TOKEN secret).",
  }),
  invalidToken: defineErrorCode("setup.invalid_token", {
    kind: "permanent",
    status: 401,
    description:
      "The setup code is wrong. Copy it again from the API Worker's logs, or from its SETUP_TOKEN secret if you set one.",
  }),
  tokenRetired: defineErrorCode("setup.token_retired", {
    kind: "permanent",
    status: 403,
    description:
      "The setup code stopped working when the first admin signed in. Sign in as an instance admin to change setup. If nobody can sign in, set the SETUP_TOKEN secret on the API Worker and open /setup?recover=1 to replace BuildBase's details.",
  }),
  recoveryTokenWeak: defineErrorCode("setup.recovery_token_weak", {
    kind: "permanent",
    status: 403,
    description:
      "SETUP_TOKEN is too short to reopen setup after the first admin: set it to a random value of at least SETUP_TOKEN_MIN_CHARACTERS characters (openssl rand -hex 32).",
  }),
  recoveryScope: defineErrorCode("setup.recovery_scope", {
    kind: "permanent",
    status: 403,
    description:
      "SETUP_TOKEN may replace only the sign-in client's id and secret and the organisation API token; the BuildBase address and organisation stay as saved. An instance admin may change those.",
  }),
  notInstanceAdmin: defineErrorCode("setup.not_instance_admin", {
    kind: "permanent",
    status: 403,
    description: "Only an instance admin can change setup.",
  }),
  appOriginsInvalid: defineErrorCode("setup.app_origins_invalid", {
    kind: "permanent",
    status: 422,
    description:
      "These app addresses cannot be used: each must be an https origin (scheme and host only) on the API's own domain. `details.origins` names them.",
  }),
  appOriginsExcludeCaller: defineErrorCode("setup.app_origins_exclude_caller", {
    kind: "permanent",
    status: 422,
    description:
      "The list leaves out the address you are using, so saving it would lock this page out. Add this address to the list, or leave the list empty to use the default.",
  }),
  returnUrlRefused: defineErrorCode("setup.return_url_refused", {
    kind: "permanent",
    status: 422,
    description:
      "BuildBase does not accept this app's redirect URL yet. In the BuildBase console, add the redirect URL shown on the Connect BuildBase step to the redirect URLs of this app's web auth client, then press Test and save again.",
  }),
  secretMissing: defineErrorCode("setup.secret_missing", {
    kind: "permanent",
    status: 422,
    description:
      "No saved value to keep for these BuildBase secrets. Enter them, then try again. `details.fields` names which.",
  }),
  credentialsRefused: defineErrorCode("setup.credentials_refused", {
    kind: "permanent",
    status: 422,
    description:
      "BuildBase refused these details. Check the fields named in the error against the BuildBase console, then try again.",
  }),
});
