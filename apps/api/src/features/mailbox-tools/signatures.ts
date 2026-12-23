/**
 * Saving signatures (CR-163; F-024 kept and sent them, nothing saved them):
 * one per mailbox, for everyone who sends from it, and one of the member's
 * own, used for a mailbox that has none. `send` adds the right one below
 * every email and reply (`signatureFor`), and drafting reads it, so nothing
 * else changes. A blank text removes it.
 */
import { AppError } from "@ce/core/errors";
import type { Id, IdFactory } from "@ce/core/ids";
import { and, eq, inJsonList, signatures, type Database } from "@ce/db";
import { ownerKeyOf, setSignature } from "../send/index.ts";
import { mailboxFor, type Member } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";

export interface SignatureView {
  /** Null for the member's own signature. */
  readonly mailboxId: string | null;
  readonly text: string;
}

/** The member's own signature, then those of `mailboxIds`; "" where none is saved. */
export async function signaturesFor(
  db: Database,
  member: Member,
  mailboxIds: readonly Id<"mbx">[],
): Promise<SignatureView[]> {
  const owners = [null, ...mailboxIds].map((mailboxId) => ({
    mailboxId,
    key: ownerKeyOf(mailboxId, mailboxId === null ? member.userId : null),
  }));
  const rows = await db.forWorkspace(member.workspaceId).select(signatures, {
    where: and(
      inJsonList(
        signatures.ownerKey,
        owners.map((owner) => owner.key),
      ),
    ),
  });
  const textOf = new Map(rows.map((row) => [row.ownerKey, row.text]));
  return owners.map(({ mailboxId, key }) => ({ mailboxId, text: textOf.get(key) ?? "" }));
}

/** Saves (or, blank, removes) a mailbox's signature, or the member's own with no mailbox. */
export async function saveSignature(
  context: { readonly db: Database; readonly newId: IdFactory; readonly isAdmin: boolean },
  member: Member,
  input: { readonly mailboxId: Id<"mbx"> | null; readonly text: string },
): Promise<SignatureView> {
  const { db } = context;
  const { mailboxId } = input;
  if (mailboxId !== null && !(await mailboxFor(db, member, mailboxId)).mine && !context.isAdmin)
    throw new AppError(MAILBOX_TOOL_ERRORS.signatureNotAllowed, { details: { mailboxId } });
  const owner = { mailboxId, userId: mailboxId === null ? member.userId : null };
  const text = input.text.replace(/\r\n?/g, "\n").trim();
  if (text === "")
    await db.batch([
      db
        .forWorkspace(member.workspaceId)
        .delete(signatures, eq(signatures.ownerKey, ownerKeyOf(owner.mailboxId, owner.userId))),
    ]);
  else await setSignature(db, member.workspaceId, owner, text, context.newId("sig"));
  return { mailboxId, text };
}
