/** The mailboxes these tools act on: a connected one the member may use, theirs or a shared one. */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { accessTo, findResource } from "../../platform/ownership/index.ts";
import { MAILBOX_RESOURCE } from "../mailboxes/model.ts";
import { findMailbox, type MailboxRow } from "../mailboxes/store.ts";

export interface Member {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
}

export interface UsedMailbox {
  readonly row: MailboxRow;
  /** The member connected it. */
  readonly mine: boolean;
}

/** The mailbox, or a 404 when it is not connected here or is another member's private one. */
export async function mailboxFor(
  db: Database,
  member: Member,
  mailboxId: Id<"mbx">,
): Promise<UsedMailbox> {
  const [row, owner] = await Promise.all([
    findMailbox(db, member.workspaceId, mailboxId),
    findResource(db, member.workspaceId, {
      resourceType: MAILBOX_RESOURCE,
      resourceId: mailboxId,
    }),
  ]);
  const who = { ...member, isAdmin: false, adminsReadPrivateContent: false };
  if (row === null || owner === null || accessTo(owner, who) !== "full")
    throw new AppError(CORE_ERRORS.notFound, { details: { mailboxId } });
  return { row, mine: owner.ownerId === member.userId };
}
