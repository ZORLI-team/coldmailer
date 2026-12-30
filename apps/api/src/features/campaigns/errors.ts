/** Error codes of campaigns and company ownership (F-042). */
import { defineErrorCode } from "@ce/core/errors";

export const CAMPAIGN_ERRORS = Object.freeze({
  notFound: defineErrorCode("campaign.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such campaign in this workspace.",
  }),
  sequenceTaken: defineErrorCode("campaign.sequence_in_use", {
    kind: "permanent",
    status: 409,
    description: "Another campaign already runs this sequence; pick or create another one.",
  }),
  sequenceHasPeople: defineErrorCode("campaign.sequence_has_people", {
    kind: "permanent",
    status: 409,
    description:
      "People are already enrolled in this campaign's sequence, so it cannot run another one. Remove them first, or create another campaign.",
  }),
  referenceNotFound: defineErrorCode("campaign.reference_not_found", {
    kind: "permanent",
    status: 404,
    description: "The offer, persona version, sequence or a mailbox named does not exist here.",
  }),
  mailboxNotAllowed: defineErrorCode("campaign.mailbox_not_allowed", {
    kind: "permanent",
    status: 403,
    description: "A mailbox in the pool is another member's private mailbox.",
  }),
  launchChecksFailed: defineErrorCode("campaign.launch_checks_failed", {
    kind: "permanent",
    status: 422,
    description:
      "The campaign cannot launch yet: fix what its launch checks name (mailboxes, domains, the footer) and launch again.",
  }),
  referenceArchived: defineErrorCode("campaign.reference_archived", {
    kind: "permanent",
    status: 409,
    description:
      "The persona, offer or sequence chosen is archived. Restore it, or choose another.",
  }),
  wrongState: defineErrorCode("campaign.wrong_state", {
    kind: "permanent",
    status: 409,
    description:
      "The campaign is not in a state that allows this (launch a draft, pause a running one, resume a paused one; an archived one does not change).",
  }),
  noMailbox: defineErrorCode("campaign.no_mailbox", {
    kind: "permanent",
    status: 409,
    description: "No mailbox of the campaign's pool can send; add or reconnect one.",
  }),
  companyClaimed: defineErrorCode("campaign.company_claimed", {
    kind: "permanent",
    status: 409,
    description:
      "Another campaign already holds this company, so this campaign cannot enrol anyone there.",
  }),
  doNotContact: defineErrorCode("campaign.do_not_contact", {
    kind: "permanent",
    status: 409,
    description: "The company's domain is on the do-not-contact list.",
  }),
  archived: defineErrorCode("campaign.archived", {
    kind: "permanent",
    status: 409,
    description: "The campaign is archived, so no one can be enrolled into it.",
  }),
  ended: defineErrorCode("campaign.ended", {
    kind: "permanent",
    status: 409,
    description:
      "The campaign's last day has passed, so no one can join it. Give it a later end date, or pick another campaign.",
  }),
  coolingDown: defineErrorCode("campaign.contact_cooling_down", {
    kind: "permanent",
    status: 409,
    description:
      "The contact finished a sequence too recently to join a campaign; `details.mayJoinAt` says from when they may.",
  }),
  noCampaign: defineErrorCode("campaign.none_for_persona", {
    kind: "permanent",
    status: 422,
    description: "No campaign targets this persona yet; create one first.",
  }),
});
