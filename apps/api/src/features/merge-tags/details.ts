/**
 * A mailbox's sender details (CR-164): what its `{{sender_...}}` tags say.
 * Whoever may send from the mailbox reads them; the person who connected it,
 * or an Owner or Admin, changes them, as with its signature (CR-163).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { eq, inJsonList, mailboxSenderDetails, type Database, type SenderTagRow } from "@ce/db";
import { mailboxFor, type Member } from "../mailbox-tools/access.ts";
import { MERGE_TAG_ERRORS } from "./errors.ts";
import type { SenderDetailsRow } from "./values.ts";

export interface SenderDetails {
  readonly name: string;
  readonly title: string;
  readonly phone: string;
  readonly bookingLink: string;
  readonly tags: readonly SenderTagRow[];
}

/** The saved details, blank where nothing is saved. */
export function detailsOf(row: SenderDetailsRow | undefined): SenderDetails {
  return {
    name: row?.name ?? "",
    title: row?.title ?? "",
    phone: row?.phone ?? "",
    bookingLink: row?.bookingLink ?? "",
    tags: row?.tags ?? [],
  };
}

export async function senderDetailsFor(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxIds: readonly string[],
): Promise<Map<string, SenderDetails>> {
  const rows = await db.forWorkspace(workspaceId).select(mailboxSenderDetails, {
    where: inJsonList(mailboxSenderDetails.mailboxId, mailboxIds),
  });
  return new Map(rows.map((row) => [row.mailboxId, detailsOf(row)]));
}

const orNull = (text: string) => (text === "" ? null : text);

export async function saveSenderDetails(
  context: { readonly db: Database; readonly isAdmin: boolean },
  member: Member,
  mailboxId: Id<"mbx">,
  input: SenderDetails,
): Promise<SenderDetails> {
  const { db, isAdmin } = context;
  if (!(await mailboxFor(db, member, mailboxId)).mine && !isAdmin)
    throw new AppError(MERGE_TAG_ERRORS.notAllowed, { details: { mailboxId } });
  const workspace = db.forWorkspace(member.workspaceId);
  await db.batch([
    workspace.delete(mailboxSenderDetails, eq(mailboxSenderDetails.mailboxId, mailboxId)),
    workspace.insert(mailboxSenderDetails, {
      mailboxId,
      name: orNull(input.name),
      title: orNull(input.title),
      phone: orNull(input.phone),
      bookingLink: orNull(input.bookingLink),
      tags: [...input.tags],
      updatedBy: member.userId,
    }),
  ]);
  return input;
}
