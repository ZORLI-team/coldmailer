/** Error codes of the sequence engine (F-032). */
import { defineErrorCode } from "@ce/core/errors";

export const SEQUENCE_ERRORS = Object.freeze({
  notFound: defineErrorCode("sequence.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such sequence in this workspace.",
  }),
  versionChanged: defineErrorCode("sequence.version_changed", {
    kind: "permanent",
    status: 409,
    description:
      "Someone saved a newer version of this sequence; reload it and make the change again.",
  }),
  enrollmentNotFound: defineErrorCode("sequence.enrollment_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such enrolment in this workspace.",
  }),
  mailboxNotInPool: defineErrorCode("sequence.mailbox_not_in_pool", {
    kind: "permanent",
    status: 403,
    description:
      "This sequence runs for a campaign: enrol from a mailbox in the campaign's pool, or add the mailbox to the pool first.",
  }),
  timeZoneNeeded: defineErrorCode("sequence.time_zone_needed", {
    kind: "permanent",
    status: 422,
    description:
      "The prospect's time zone is not known: none was given and none is stored for the contact. Name it to enrol them.",
  }),
  footerRequired: defineErrorCode("sequence.footer_required", {
    kind: "permanent",
    status: 422,
    description:
      "Cold email needs a postal address and an opt-out line. Enrol through a campaign, which has its own footer, or save the workspace's compliance footer (settings section compliance_footer) first.",
  }),
  alreadyEnrolled: defineErrorCode("sequence.already_enrolled", {
    kind: "permanent",
    status: 409,
    description:
      "This address is already in a running sequence in this workspace; stop that enrolment first.",
  }),
  suppressed: defineErrorCode("sequence.address_suppressed", {
    kind: "permanent",
    status: 409,
    description:
      "This address asked not to be written to again (or bounced); it cannot be enrolled.",
  }),
  mailboxNotAllowed: defineErrorCode("sequence.mailbox_not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "This mailbox cannot send this sequence: it is someone else's private mailbox, or it cannot send now.",
  }),
  workflowUnavailable: defineErrorCode("sequence.workflow_unavailable", {
    kind: "retryable",
    status: 503,
    description: "The sequence could not be started just now; try again in a moment.",
  }),
});
