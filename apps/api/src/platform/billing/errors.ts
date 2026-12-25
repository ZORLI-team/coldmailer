/** Error codes of hosted mode (F-050): credits, plan features and plan limits. */
import { defineErrorCode } from "@ce/core/errors";

export const BILLING_ERRORS = Object.freeze({
  insufficientCredits: defineErrorCode("billing.insufficient_credits", {
    kind: "permanent",
    status: 402,
    description:
      "This workspace has run out of credits for reading company sites. Buy more credits in the workspace's billing settings, then try again.",
  }),
  featureNotInPlan: defineErrorCode("billing.feature_not_in_plan", {
    kind: "permanent",
    status: 403,
    description:
      "This workspace's plan does not include this feature. Change the plan in the workspace's billing settings.",
  }),
  limitReached: defineErrorCode("billing.limit_reached", {
    kind: "permanent",
    status: 402,
    description:
      "This workspace's plan allows no more of these. Remove one or change the plan in the workspace's billing settings.",
  }),
});
