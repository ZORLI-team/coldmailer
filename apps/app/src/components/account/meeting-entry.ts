/** What the timeline says of a meeting booked or cancelled in Cal.com or Calendly (CR-158). */
import { formatMoment } from "../../lib/format.ts";
import { aw } from "./messages.ts";
import type { TimelineEntry } from "./queries.ts";

type MeetingEntry = Extract<TimelineEntry, { type: "meeting_booked" | "meeting_cancelled" }>;

export function meetingText({ type, person, startsAt }: MeetingEntry): string {
  if (type === "meeting_cancelled") return aw("account.timeline.meetingCancelled", { person });
  return startsAt === null
    ? aw("account.timeline.meetingBookedNoTime", { person })
    : aw("account.timeline.meetingBooked", { person, when: formatMoment(startsAt) });
}
