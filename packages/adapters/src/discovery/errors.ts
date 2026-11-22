/**
 * The failures every discovery adapter reports: a key the provider refuses
 * is permanent (the workspace enters a new one), a provider that is busy,
 * failing or silent is retryable, and an answer that does not parse is the
 * provider's fault.
 */
import { defineErrorCode } from "@ce/core/errors";

export const DISCOVERY_ERRORS = Object.freeze({
  keyRefused: defineErrorCode("discovery.key_refused", {
    kind: "permanent",
    status: 422,
    description:
      "The discovery provider refused the workspace's key, or the key's plan does not allow searches. Enter a new key.",
  }),
  unavailable: defineErrorCode("discovery.unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The discovery provider could not be reached, asked us to slow down or failed. Try again later.",
  }),
  badAnswer: defineErrorCode("discovery.bad_answer", {
    kind: "permanent",
    status: 502,
    description: "The discovery provider answered something we could not read.",
  }),
});
export type DiscoveryErrorCode = (typeof DISCOVERY_ERRORS)[keyof typeof DISCOVERY_ERRORS]["code"];
