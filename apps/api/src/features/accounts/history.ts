/**
 * Account history rows (CR-133): what a removal leaves behind for the
 * timeline, built as a query for the same batch as the delete, so the
 * entry and the change land together or not at all. Each removal is
 * recorded once (a unique `dedupe_key`), so two people removing the same
 * thing at once leave one entry.
 */
import {
  accountHistory,
  type AccountHistoryDetail,
  type AccountHistoryKind,
  type ScopedRepository,
} from "@ce/db";
import type { EditContext } from "./edits.ts";
import type { CommitmentRow, IntroductionRow, NoteRow, RelationshipRow } from "./store.ts";

export interface Removed {
  readonly kind: Exclude<AccountHistoryKind, "attribute_changed">;
  readonly companyId: string;
  readonly subjectId: string;
  /** When what was removed was first recorded: with the subject, what makes the removal unique. */
  readonly madeAt: number;
  readonly detail: AccountHistoryDetail;
  readonly contactId?: string | null;
  readonly relatedContactId?: string | null;
  readonly toAddress?: string | null;
  readonly nameKey?: string | null;
  readonly threadId?: string | null;
  readonly mailboxId?: string | null;
}

/** The insert recording `removed`, for the batch that deletes it. */
export function removalRow(
  repository: ScopedRepository,
  context: Pick<EditContext, "actor" | "now">,
  removed: Removed,
) {
  return repository.insert(
    accountHistory,
    {
      companyId: removed.companyId,
      kind: removed.kind,
      subjectId: removed.subjectId,
      entityId: null,
      contactId: removed.contactId ?? null,
      relatedContactId: removed.relatedContactId ?? null,
      toAddress: removed.toAddress ?? null,
      nameKey: removed.nameKey ?? null,
      threadId: removed.threadId ?? null,
      mailboxId: removed.mailboxId ?? null,
      detail: removed.detail,
      beforeValue: null,
      afterValue: null,
      changedBy: context.actor,
      changedAt: context.now(),
      dedupeKey: `${removed.kind}:${removed.subjectId}:${String(removed.madeAt)}`,
    },
    { ignoreConflicts: true },
  );
}

export function removedCommitment(row: CommitmentRow): Removed {
  return {
    kind: "commitment_removed",
    companyId: row.companyId,
    subjectId: row.id,
    madeAt: row.createdAt,
    detail: { kind: row.kind, text: row.text, saidAt: row.saidAt },
    contactId: row.contactId,
    toAddress: row.toAddress,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
  };
}

/** A note is everyone's who may see the company: it has no mailbox. */
export function removedNote(row: NoteRow): Removed {
  return {
    kind: "note_removed",
    companyId: row.companyId,
    subjectId: row.id,
    madeAt: row.createdAt,
    detail: { text: row.text, version: row.version },
  };
}

export function removedRelationship(row: RelationshipRow): Removed {
  return {
    kind: "relationship_removed",
    companyId: row.companyId,
    subjectId: row.id,
    madeAt: row.createdAt,
    detail: { kind: row.kind },
    contactId: row.contactId,
    relatedContactId: row.relatedContactId,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
  };
}

export function removedIntroduction(row: IntroductionRow): Removed {
  return {
    kind: "introduction_removed",
    companyId: row.companyId,
    subjectId: `${row.introducedBy}:${row.nameKey}`,
    madeAt: row.createdAt,
    detail: { name: row.name },
    contactId: row.introducedBy,
    nameKey: row.nameKey,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
  };
}
