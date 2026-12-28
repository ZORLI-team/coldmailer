/**
 * A mailbox's placement tests as a member sees them (CR-252). A copy in a
 * mailbox the member may not use, such as a teammate's private one, is left
 * out, and so is a test with no other copy.
 */
import type { Id } from "@ce/core/ids";
import type { StoredPlacementCopy } from "@ce/db";
import { listVisible } from "../../mailboxes/list.ts";
import type { SendContext } from "../../send/index.ts";
import { mailboxFor, type Member } from "../access.ts";
import { latestTests, type PlacementTestRow } from "./store.ts";

export interface PlacementTestView {
  readonly id: string;
  readonly mailboxId: string;
  readonly subject: string;
  readonly sentAt: number;
  /** Every copy was found or given up on. */
  readonly finished: boolean;
  readonly copies: StoredPlacementCopy[];
}

export function viewOf(row: PlacementTestRow, copies = row.copies): PlacementTestView {
  return {
    id: row.id,
    mailboxId: row.mailboxId,
    subject: row.subject,
    sentAt: row.sentAt,
    finished: copies.every((copy) => copy.result !== "waiting"),
    copies,
  };
}

export async function placementTestsOf(
  context: Pick<SendContext, "runtime" | "coordinators">,
  member: Member,
  mailboxId: Id<"mbx">,
): Promise<PlacementTestView[]> {
  const { db } = context.runtime;
  await mailboxFor(db, member, mailboxId);
  const [rows, visible] = await Promise.all([
    latestTests(db, member.workspaceId, mailboxId),
    listVisible(context, member),
  ]);
  const seen = new Set<string>(visible.map((mailbox) => mailbox.id));
  return rows
    .map((row) =>
      viewOf(
        row,
        row.copies.filter((copy) => row.startedBy === member.userId || seen.has(copy.mailboxId)),
      ),
    )
    .filter((test) => test.copies.length > 0);
}
