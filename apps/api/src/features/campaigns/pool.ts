/**
 * The campaign's mailbox pool at work (F-042, AC-F018-4): which mailbox a
 * new enrolment sends from (of the pool's mailboxes that can send, the one
 * with the fewest running enrolments), and, when the pool changes, moving
 * the enrolments that wait for a removed mailbox onto it.
 */
import type { Id } from "@ce/core/ids";
import { and, enrollments, eq, type Database } from "@ce/db";
import { poolMailbox } from "../sequences/campaign.ts";
import type { SequenceRuns } from "../sequences/runs.ts";
import { changeEach } from "../sequences/change-each.ts";
import { moveEnrollment, type ChangeContext } from "../sequences/transitions.ts";
import type { CampaignRow } from "./store.ts";

/** The pool mailbox a new enrolment of the campaign sends from, or null when none can send. */
export async function pickMailbox(
  db: Database,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
): Promise<Id<"mbx"> | null> {
  return await poolMailbox(db, workspaceId, campaign.id);
}

/** Moves the campaign's enrolments paused for a removed mailbox onto the pool, and wakes them. */
export async function reassignWaiting(
  change: ChangeContext & { readonly runs: SequenceRuns },
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
): Promise<Id<"enr">[]> {
  const { db } = change.runtime;
  const moved = await changeEach(
    change.runtime,
    workspaceId,
    and(
      eq(enrollments.sequenceId, campaign.sequenceId),
      eq(enrollments.pauseReason, "mailbox_removed"),
    ),
    async (row) => {
      const target = await poolMailbox(db, workspaceId, campaign.id, { except: row.mailboxId });
      return target === null
        ? null
        : await moveEnrollment(change, row, { campaignId: campaign.id, mailboxId: target });
    },
  );
  for (const id of moved) await change.runs.wake(id);
  return moved;
}
