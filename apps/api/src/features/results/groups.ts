/** The groups one enrolment's send or reply counts toward (F-043). */
import type { Group } from "./counts.ts";
import type { EnrollmentFacts } from "./enrollment-facts.ts";
import { TOTAL_KEY } from "./keys.ts";

export function groupsOf(
  facts: Pick<
    EnrollmentFacts,
    "personaId" | "angleKey" | "angleLabel" | "whyNow" | "subjectKey" | "subjectLabel"
  >,
  position: number | null,
  mailboxId: string | null,
): Group[] {
  const groups: Group[] = [{ dimension: "total", key: TOTAL_KEY }];
  if (facts.personaId !== null) groups.push({ dimension: "persona", key: facts.personaId });
  if (facts.angleKey !== null)
    groups.push({ dimension: "angle", key: facts.angleKey, label: facts.angleLabel });
  if (facts.whyNow !== null) groups.push({ dimension: "why_now", key: facts.whyNow });
  if (facts.subjectKey !== null)
    groups.push({ dimension: "subject", key: facts.subjectKey, label: facts.subjectLabel });
  if (position !== null) groups.push({ dimension: "step", key: String(position) });
  if (mailboxId !== null) groups.push({ dimension: "mailbox", key: mailboxId });
  return groups;
}
