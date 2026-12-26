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
  undoExpired: defineErrorCode("review.undo_expired", {
    kind: "permanent",
    status: 409,
    description:
      "This rejection can no longer be undone: only its reviewer may undo it, within REVIEW_UNDO_SECONDS.",
  }),
  flagged: defineErrorCode("review.angle_flagged", {
    kind: "permanent",
    status: 422,
    description:
      "This angle failed a check, so it cannot be approved as written: edit its text first, or reject it.",
  }),
  angleStale: defineErrorCode("review.angle_stale", {
    kind: "permanent",
    status: 409,
    description:
      "This angle is from an older research run, or its company no longer fits the persona; reload the review list.",
  }),
  offerDiffers: defineErrorCode("review.angle_offer_differs", {
    kind: "permanent",
    status: 409,
    description:
      "This angle sells a different offer from the campaign's, so its first email would pitch one thing and the replies another. Research the company again for this campaign, or reject the angle.",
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
  figureUnsupported: defineErrorCode("review.figure_unsupported", {
    kind: "permanent",
    status: 422,
    description:
      "The email states a figure that is in none of the saved sources or the offer. Leave it out, or use one that is.",
  }),
  emailChanged: defineErrorCode("review.email_changed", {
    kind: "permanent",
    status: 409,
    description: "This first email was edited since it was shown. Read it again, then approve it.",
  }),
  beingRewritten: defineErrorCode("review.being_rewritten", {
    kind: "permanent",
    status: 409,
    description:
      "This first email was sent back and an agent is writing it again. It comes back to Review when it is done.",
  }),
  alreadyEmailing: defineErrorCode("review.already_emailing", {
    kind: "permanent",
    status: 409,
    description:
      "This contact is being emailed already, from an earlier first email, so this one was not approved and will not be sent. Stop their sequence first to send it.",
  }),
  alreadySent: defineErrorCode("review.already_sent", {
    kind: "permanent",
    status: 409,
    description:
      "This very email went out before its approval was taken back, so it is not sent again. Reject it, or send it back to have another one written.",
  }),
  noCompanies: defineErrorCode("calibration.no_companies", {
    kind: "permanent",
    status: 422,
    description:
      "There are no companies to research: none are imported, or a sequence is emailing someone at each. Import some first.",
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
  researchRunning: defineErrorCode("research_batch.running", {
    kind: "permanent",
    status: 409,
    description:
      "This persona's companies are being researched already; wait for that to finish, or stop it.",
  }),
  nothingToResearch: defineErrorCode("research_batch.nothing_to_research", {
    kind: "permanent",
    status: 422,
    description:
      "No company waits for research for this persona: each is researched for its current version, being researched, on the do-not-contact list, or not in the workspace.",
  }),
  noNewPeople: defineErrorCode("new_people.nothing_to_write", {
    kind: "permanent",
    status: 422,
    description:
      "No new person waits for a first email: each has one, is being emailed already, or is at a company that has its most people.",
  }),
  researchNotRunning: defineErrorCode("research_batch.not_running", {
    kind: "permanent",
    status: 404,
    description: "Nothing is being researched for this persona just now.",
  }),
});
