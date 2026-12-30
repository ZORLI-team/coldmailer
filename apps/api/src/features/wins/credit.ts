/**
 * Which outreach a win is counted for (CR-255), as for booked meetings
 * (CR-158): the enrolment that last emailed the person, else the one that
 * last emailed anyone at the company, with the day of its first email.
 */
import { and, desc, enrollments, eq, inJsonList, resultSends, type ScopedRepository } from "@ce/db";
import { enrollmentFacts } from "../results/enrollment-facts.ts";
import { dayOf } from "../results/keys.ts";

export interface Credit {
  readonly enrollmentId: string | null;
  readonly campaignId: string | null;
  readonly personaId: string | null;
  readonly day: string | null;
}

const NOBODY_WROTE: Credit = Object.freeze({
  enrollmentId: null,
  campaignId: null,
  personaId: null,
  day: null,
});

export async function creditFor(
  repository: ScopedRepository,
  { companyId, contactId }: { readonly companyId: string; readonly contactId: string | null },
): Promise<Credit> {
  const rows = await repository.select(enrollments, {
    where: eq(enrollments.companyId, companyId),
  });
  const last = async (of: typeof rows) => {
    if (of.length === 0) return null;
    const ids = of.map(({ id }) => id);
    const [send] = await repository.select(resultSends, {
      where: and(inJsonList(resultSends.enrollmentId, ids)),
      orderBy: [desc(resultSends.sentAt), desc(resultSends.messageId)],
      limit: 1,
    });
    return send ?? null;
  };
  const theirs = contactId === null ? [] : rows.filter((row) => row.contactId === contactId);
  const send = (await last(theirs)) ?? (await last(rows));
  if (send === null) return NOBODY_WROTE;
  const found = await enrollmentFacts(repository, send.enrollmentId);
  if (found === null) return NOBODY_WROTE;
  const { campaignId, personaId, firstSentAt } = found.facts;
  return {
    enrollmentId: send.enrollmentId,
    campaignId,
    personaId,
    day: dayOf(firstSentAt ?? send.sentAt),
  };
}
