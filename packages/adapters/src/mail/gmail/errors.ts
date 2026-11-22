/**
 * Gmail's own failure, beside the shared `mail.*` codes: a Pub/Sub push
 * whose token is missing, forged, expired or meant for another endpoint.
 */
import { defineErrorCode } from "@ce/core/errors";

export const GMAIL_ERRORS = Object.freeze({
  pushUnverified: defineErrorCode("gmail.push_unverified", {
    kind: "permanent",
    status: 401,
    description:
      "The Gmail push did not carry a valid Google-signed token for this endpoint, so it was ignored.",
  }),
});
