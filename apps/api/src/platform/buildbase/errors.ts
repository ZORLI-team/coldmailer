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
  apiTokenRefused: defineErrorCode("buildbase.api_token_refused", {
    kind: "permanent",
    status: 503,
    description:
      "BuildBase refused the org API token for a background call. An instance admin should check it on the setup page.",
  }),
});
