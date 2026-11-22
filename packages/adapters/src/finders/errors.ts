/**
 * The failures every finder adapter reports: a key the provider refuses (or
 * whose plan ran out) is permanent (the workspace enters a new one), a
 * provider that is busy, failing or silent is retryable, and an answer
 * that does not parse is the provider's fault.
 */
import { defineErrorCode } from "@ce/core/errors";

export const FINDER_ERRORS = Object.freeze({
  keyRefused: defineErrorCode("finder.key_refused", {
    kind: "permanent",
    status: 422,
    description:
      "The finder refused the workspace's key, or the key's plan has no searches left. Enter a new key.",
  }),
  unavailable: defineErrorCode("finder.unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The finder could not be reached, asked us to slow down or failed. Try again later.",
  }),
  badAnswer: defineErrorCode("finder.bad_answer", {
    kind: "permanent",
    status: 502,
    description: "The finder answered something we could not read.",
  }),
});
export type FinderErrorCode = (typeof FINDER_ERRORS)[keyof typeof FINDER_ERRORS]["code"];
