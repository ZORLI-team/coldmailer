/** Error codes of offers (F-033). */
import { defineErrorCode } from "@ce/core/errors";

export const OFFER_ERRORS = Object.freeze({
  notFound: defineErrorCode("offer.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such offer, version or approved answer in this workspace.",
  }),
  versionChanged: defineErrorCode("offer.version_changed", {
    kind: "permanent",
    status: 409,
    description:
      "Someone saved a newer version of this offer; reload it and make the change again.",
  }),
  answersChanged: defineErrorCode("offer.answers_changed", {
    kind: "permanent",
    status: 409,
    description: "Someone saved an approved answer to this offer at the same moment; try again.",
  }),
  answersFull: defineErrorCode("offer.answers_full", {
    kind: "permanent",
    status: 409,
    description:
      "This offer keeps as many approved answers as it may; remove one you no longer use first.",
  }),
  draftNotFound: defineErrorCode("offer.draft_not_found", {
    kind: "permanent",
    status: 404,
    description: "The reply draft this answer comes from is not in this workspace.",
  }),
  addressRefused: defineErrorCode("offer.address_refused", {
    kind: "permanent",
    status: 400,
    description:
      "The product address must be a public https address with a domain name, such as https://example.com.",
  }),
  pageUnreachable: defineErrorCode("offer.page_unreachable", {
    kind: "permanent",
    status: 422,
    description:
      "The product page could not be read: it did not answer in time, answered with an error, or is not a web page. Check the address, or write the offer by hand.",
  }),
  draftFailed: defineErrorCode("offer.draft_failed", {
    kind: "permanent",
    status: 422,
    description:
      "The agent could not write an offer from this page (no model could answer, or the monthly AI spend cap is reached). Write the offer by hand, or try again later.",
  }),
});
