/**
 * Meeting events (CR-158), spread into `MAIL_EVENT_CATALOG` through
 * `notification-catalog.ts` (`catalog.ts` is at its line limit). A prospect
 * booked, or cancelled, a meeting in a member's own Cal.com or Calendly.
 * Ids and the start time only, never the attendee's address or name.
 * Subject: `meeting:<id>`. Topic: `send`.
 */
import { SCHEDULING_PROVIDERS } from "../kinds/index.ts";
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const meeting = {
  meetingId: idSchema("mtg"),
  provider: z.enum(SCHEDULING_PROVIDERS),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
  /** When the meeting starts (ms); null when the scheduling tool did not say. */
  startsAt: z.number().int().nullable(),
};

export const MEETING_EVENTS = Object.freeze({
  /** Someone the workspace writes to, or a colleague of theirs, booked a meeting. */
  meetingBooked: defineEvent("meeting.booked", 1, z.strictObject(meeting), { topic: "send" }),
  /** The meeting was cancelled. Moving it to another time is not a cancellation. */
  meetingCancelled: defineEvent("meeting.cancelled", 1, z.strictObject(meeting), {
    topic: "send",
  }),
});
