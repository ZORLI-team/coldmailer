/**
 * Graph's own failure, beside the shared `mail.*` codes: a notification
 * whose subscription is unknown or whose clientState does not match.
 */
import { defineErrorCode } from "@ce/core/errors";

export const GRAPH_ERRORS = Object.freeze({
  notificationUnverified: defineErrorCode("graph.notification_unverified", {
    kind: "permanent",
    status: 401,
    description:
      "The Graph notification named no subscription of this server, or its clientState did not match, so it was ignored.",
  }),
});
