/**
 * Booked meetings (CR-158): a workspace connects its own Cal.com or
 * Calendly, and a booking by someone it wrote to marks the meeting as
 * booked, which stops the emails to that company. Other features react to
 * `meeting.booked` and `meeting.cancelled`, or read `meetings`.
 */
export { BOOKING_WEBHOOK_PREFIX } from "./connections.ts";
export { bookingContextFor, setBookingOverrides, type BookingOverrides } from "./context.ts";
export { BOOKING_ERRORS } from "./errors.ts";
export { upcomingMeetingGuard } from "./guard.ts";
export { bookingConnectionRoutes } from "./http/index.ts";
export { receiveBooking } from "./receive.ts";
export { enrollmentsOf, peopleOf } from "./party.ts";
export { currentMeeting, findMeeting, meetingsOf } from "./read.ts";
export { BOOKING_ACTOR, type MeetingRow } from "./record.ts";
