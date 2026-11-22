/**
 * The failures a CRM adapter reports: a key the CRM refuses is permanent
 * (the workspace enters a new one), a CRM that is busy, failing or silent is
 * retryable, and an answer that does not parse is the CRM's fault.
 */
import { defineErrorCode } from "@ce/core/errors";

export const CRM_ERRORS = Object.freeze({
  keyRefused: defineErrorCode("crm.key_refused", {
    kind: "permanent",
    status: 422,
    description:
      "The CRM refused the workspace's key, or the key lacks a scope it needs. Enter a new key.",
  }),
  unavailable: defineErrorCode("crm.unavailable", {
    kind: "retryable",
    status: 503,
    description: "The CRM could not be reached, asked us to slow down or failed. Try again later.",
  }),
  badAnswer: defineErrorCode("crm.bad_answer", {
    kind: "permanent",
    status: 502,
    description: "The CRM answered something we could not read, or refused what we sent.",
  }),
});
export type CrmErrorCode = (typeof CRM_ERRORS)[keyof typeof CRM_ERRORS]["code"];
