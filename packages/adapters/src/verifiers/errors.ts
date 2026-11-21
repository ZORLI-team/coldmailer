/**
 * The failures every verifier adapter reports: a key the provider refuses
 * (or whose credits ran out) is permanent (the workspace enters a new
 * one), a provider that is busy, failing or silent is retryable, and an
 * answer that does not parse is the provider's fault.
 */
import { defineErrorCode } from "@ce/core/errors";

export const VERIFIER_ERRORS = Object.freeze({
  keyRefused: defineErrorCode("verifier.key_refused", {
    kind: "permanent",
    status: 422,
    description:
      "The verifier refused the workspace's key, or the key has no credits left. Enter a new key.",
  }),
  unavailable: defineErrorCode("verifier.unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The verifier could not be reached, asked us to slow down or failed. Try again later.",
  }),
  badAnswer: defineErrorCode("verifier.bad_answer", {
    kind: "permanent",
    status: 502,
    description: "The verifier answered something we could not read.",
  }),
});
export type VerifierErrorCode = (typeof VERIFIER_ERRORS)[keyof typeof VERIFIER_ERRORS]["code"];
