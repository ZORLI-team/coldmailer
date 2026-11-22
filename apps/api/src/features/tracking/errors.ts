/** Error codes of link and open tracking (F-046). */
import { defineErrorCode } from "@ce/core/errors";

export const TRACKING_ERRORS = Object.freeze({
  campaignNotFound: defineErrorCode("tracking.campaign_not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such campaign.",
  }),
  sequenceNotFound: defineErrorCode("tracking.sequence_not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such sequence.",
  }),
});
