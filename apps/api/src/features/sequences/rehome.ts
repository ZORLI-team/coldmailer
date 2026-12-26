/** Moving an enrolment whose mailbox is gone to another one of its campaign's pool (AC-F018-4). */
import { campaignOfEnrollment, poolMailbox } from "./campaign.ts";
import { workspaceOf, type EnrollmentRow } from "./store.ts";
import { moveEnrollment, type ChangeContext } from "./transitions.ts";

/** The moved enrolment, or null when it has no campaign running or no other mailbox there can send. */
export async function moveToPool(
  change: ChangeContext,
  row: EnrollmentRow,
): Promise<EnrollmentRow | null> {
  const { db } = change.runtime;
  const workspaceId = workspaceOf(row);
  // Its own campaign's pool, never a newer campaign's of the same sequence (CR-139).
  const campaign = await campaignOfEnrollment(db, workspaceId, row);
  if (campaign === null || campaign.status === "archived") return null;
  const mailboxId = await poolMailbox(db, workspaceId, campaign.id, { except: row.mailboxId });
  return mailboxId === null
    ? null
    : await moveEnrollment(change, row, { campaignId: campaign.id, mailboxId });
}
