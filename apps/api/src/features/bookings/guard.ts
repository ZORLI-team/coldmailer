/**
 * The booked-meeting enrolment guard (CR-158): while someone at a company
 * has a meeting ahead of them, nobody there joins a sequence. Once it has
 * taken place, or is cancelled, enrolling there is a person's choice again.
 * A meeting whose time is not known holds nobody back.
 */
import { AppError } from "@ce/core/errors";
import { and, eq, gt, meetings, type ScopedRepository } from "@ce/db";
import { companyDomainOf } from "../sequences/company.ts";
import type { EnrollmentGuard } from "../sequences/guards.ts";
import { BOOKING_ERRORS } from "./errors.ts";

const NOTHING = Object.freeze({ queries: [], events: [] });

async function upcomingMeeting(
  repository: ScopedRepository,
  who: { address: string; companyId: string | null; companyDomain: string | null },
  now: number,
) {
  const rows = await repository.select(meetings, {
    where: and(eq(meetings.status, "booked"), gt(meetings.startsAt, now)),
  });
  return rows.find(
    (row) =>
      row.address === who.address ||
      (row.companyId !== null && row.companyId === who.companyId) ||
      (who.companyDomain !== null && companyDomainOf(row.address) === who.companyDomain),
  );
}

export const upcomingMeetingGuard: EnrollmentGuard = async (runtime, enrolment) => {
  const meeting = await upcomingMeeting(
    runtime.db.forWorkspace(enrolment.workspaceId),
    enrolment,
    runtime.now(),
  );
  if (meeting !== undefined)
    throw new AppError(BOOKING_ERRORS.meetingUpcoming, { details: { meetingId: meeting.id } });
  return NOTHING;
};
