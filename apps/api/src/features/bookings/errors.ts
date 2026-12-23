/** Error codes of booking connections and meetings (CR-158). */
import { defineErrorCode } from "@ce/core/errors";

export const BOOKING_ERRORS = Object.freeze({
  notFound: defineErrorCode("booking.not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such booking connection.",
  }),
  limitReached: defineErrorCode("booking.limit_reached", {
    kind: "permanent",
    status: 422,
    description: "This workspace holds the most booking connections it may. Remove one first.",
  }),
  alreadyConnected: defineErrorCode("booking.already_connected", {
    kind: "permanent",
    status: 409,
    description: "This Calendly account is already connected.",
  }),
  unverified: defineErrorCode("booking.unverified", {
    kind: "permanent",
    status: 401,
    description: "The delivery is not signed with this connection's secret, so it was ignored.",
  }),
  meetingUpcoming: defineErrorCode("booking.meeting_upcoming", {
    kind: "permanent",
    status: 409,
    description:
      "Someone at this company has a meeting booked, so nobody there is added to a sequence until it has taken place.",
  }),
});
