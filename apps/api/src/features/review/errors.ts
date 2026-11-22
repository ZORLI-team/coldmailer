/** Error codes of the review queue and calibration (F-041). */
import { defineErrorCode } from "@ce/core/errors";

export const REVIEW_ERRORS = Object.freeze({
  notFound: defineErrorCode("review.not_found", {
    kind: "permanent",
    status: 404,
    description: "This contact has no angle waiting for review in this workspace.",
  }),
  alreadyReviewed: defineErrorCode("review.already_reviewed", {
    kind: "permanent",
    status: 409,
    description: "This angle was already approved or rejected.",
  }),
  flagged: defineErrorCode("review.angle_flagged", {
    kind: "permanent",
    status: 422,
    description:
      "This angle failed a check, so it cannot be approved as written: edit its text first, or reject it.",
  }),
  notEnrollable: defineErrorCode("review.not_enrollable", {
    kind: "permanent",
    status: 409,
    description:
      "The contact's address cannot be enrolled: it is missing, invalid, risky or at a free mail service.",
  }),
  timeZoneNeeded: defineErrorCode("review.time_zone_needed", {
    kind: "permanent",
    status: 422,
    description: "The contact's time zone is not known; name it to enrol them.",
  }),
  slotsMissing: defineErrorCode("review.sequence_slots_missing", {
    kind: "permanent",
    status: 422,
    description:
      "The sequence's first email has slots the angle cannot fill; pick a sequence whose first email uses its slots.",
  }),
  slotUnknown: defineErrorCode("review.slot_unknown", {
    kind: "permanent",
    status: 422,
    description: "An edited slot is not one of the angle's slots.",
  }),
  noCompanies: defineErrorCode("calibration.no_companies", {
    kind: "permanent",
    status: 422,
    description: "There are no companies to research yet; import some first.",
  }),
  notInSample: defineErrorCode("calibration.not_in_sample", {
    kind: "permanent",
    status: 404,
    description: "This company is not in the persona's calibration sample.",
  }),
  proposalNotFound: defineErrorCode("proposal.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no open proposal with this key for the persona.",
  }),
  proposalStale: defineErrorCode("proposal.no_longer_applies", {
    kind: "permanent",
    status: 409,
    description: "The persona already says this; the proposal was closed.",
  }),
});
