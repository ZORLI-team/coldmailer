// @ts-check
/**
 * The harness's own error codes (AppError, CL-CODE-05). A failure the run
 * can explain becomes a failed check in the report; these are thrown only
 * when a service the harness talks to answers something it cannot use.
 */
import { AppError, defineErrorCode } from "@ce/core/errors";

export const ROUND_TRIP_ERRORS = Object.freeze({
  googleRefused: defineErrorCode("e2e_real.google_refused", {
    kind: "permanent",
    status: 502,
    description: "Google refused a call made for the prospect's test account.",
  }),
  signInFailed: defineErrorCode("e2e_real.sign_in_failed", {
    kind: "permanent",
    status: 401,
    description: "The test person could not be signed in to the API.",
  }),
  noWorkspace: defineErrorCode("e2e_real.no_workspace", {
    kind: "permanent",
    status: 400,
    description: "The workspace to act in could not be chosen.",
  }),
});

/**
 * @param {keyof typeof ROUND_TRIP_ERRORS} name
 * @param {string} message What happened, without any token or secret.
 */
export function roundTripError(name, message) {
  return new AppError(ROUND_TRIP_ERRORS[name], { message });
}
