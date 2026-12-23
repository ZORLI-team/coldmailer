/** Reading recorded meetings (CR-158), for the handlers, the timeline and the company page. */
import { and, desc, eq, meetings, type ScopedRepository } from "@ce/db";
import type { MeetingRow } from "./record.ts";

export async function findMeeting(
  repository: ScopedRepository,
  id: string,
): Promise<MeetingRow | null> {
  const [row] = await repository.select(meetings, { where: eq(meetings.id, id), limit: 1 });
  return row ?? null;
}

/** Every meeting booked at the company, newest booking first. */
export async function meetingsOf(
  repository: ScopedRepository,
  companyId: string,
): Promise<MeetingRow[]> {
  return await repository.select(meetings, {
    where: eq(meetings.companyId, companyId),
    orderBy: [desc(meetings.bookedAt), desc(meetings.id)],
  });
}

/** The company's latest meeting that was not cancelled, or null. */
export async function currentMeeting(
  repository: ScopedRepository,
  companyId: string,
): Promise<MeetingRow | null> {
  const [row] = await repository.select(meetings, {
    where: and(eq(meetings.companyId, companyId), eq(meetings.status, "booked")),
    orderBy: [desc(meetings.bookedAt), desc(meetings.id)],
    limit: 1,
  });
  return row ?? null;
}
