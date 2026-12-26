/** Error codes of sign-in and sessions (F-011). */
import { defineErrorCode } from "@ce/core/errors";

export const BUILDBASE_ERRORS = Object.freeze({
  signInFailed: defineErrorCode("auth.sign_in_failed", {
    kind: "permanent",
    status: 401,
    description: "Sign-in did not work. Start again from the sign-in page.",
  }),
  recentSignInRequired: defineErrorCode("auth.recent_sign_in_required", {
    kind: "permanent",
    status: 403,
    description: "This action needs a recent sign-in. Sign in again, then retry.",
  }),
  workspaceRequired: defineErrorCode("auth.workspace_required", {
    kind: "permanent",
    status: 400,
    description: "Choose a workspace: send its BuildBase id in the X-Workspace-Id header.",
  }),
  workspaceNotProvisioned: defineErrorCode("auth.workspace_not_provisioned", {
    kind: "permanent",
    status: 403,
    description: "This workspace is not ready yet. Try again in a moment.",
  }),
  clientSecretRefused: defineErrorCode("buildbase.client_secret_refused", {
    kind: "permanent",
    status: 503,
    description:
      "BuildBase refused this app's sign-in client: its client secret (or id) saved on this instance is not the current one, so nobody can sign in. An instance admin must save the current client secret on the setup page. If nobody can sign in, someone with access to the API Worker in Cloudflare sets its SETUP_TOKEN secret and opens /setup?recover=1 to replace BuildBase's details.",
  }),
  sessionEnded: defineErrorCode("buildbase.session_ended", {
    kind: "retryable",
    status: 503,
    description: "BuildBase ended the session of a background call; the next try starts a new one.",
  }),
  apiTokenRefused: defineErrorCode("buildbase.api_token_refused", {
    kind: "permanent",
    status: 503,
    description:
      "BuildBase refused the org API token for a background call. An instance admin should check it on the setup page.",
  }),
});
