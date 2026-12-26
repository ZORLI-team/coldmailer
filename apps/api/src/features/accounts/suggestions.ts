/**
 * Suggested commitments, as people and agents see and decide them (CR-131):
 * the ones waiting, newest first; Keep makes one a normal commitment (with
 * its words, kind and figure corrected when the person says so) and marks
 * it kept, in one batch; Dismiss marks it dismissed. A decided suggestion
 * stays, so it is never suggested again and the timeline can show it.
 * Like commitments read from mail, a suggestion from a mailbox the person
 * may not read is not theirs to see or decide.
 */
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  and,
  eq,
  type CommitmentKind,
  type CommitmentValue,
} from "@ce/db";
import type { EditContext } from "./edits.ts";
import { valueOf } from "./edits.ts";
import { ACCOUNT_ERRORS } from "./errors.ts";
import { companyOf } from "./store.ts";

export { suggestionsOf, type SuggestionRow } from "./store.ts";

async function waiting(context: EditContext, companyId: string, id: string) {
  const repository = context.db.forWorkspace(context.workspaceId);
  await companyOf(repository, companyId);
  const [row] = await repository.select(accountCommitmentSuggestions, {
    where: and(
      eq(accountCommitmentSuggestions.id, id),
      eq(accountCommitmentSuggestions.companyId, companyId),
    ),
    limit: 1,
  });
  if (row === undefined || !context.readable(row.mailboxId))
    throw new AppError(ACCOUNT_ERRORS.suggestionNotFound);
  if (row.status !== "suggested")
    throw new AppError(ACCOUNT_ERRORS.suggestionDecided, { details: { status: row.status } });
  return row;
}

export interface KeepInput {
  readonly kind?: CommitmentKind | undefined;
  readonly text?: string | undefined;
  /** The figure it states; when left out, read from the text, else the suggestion's own. */
  readonly value?: CommitmentValue | null | undefined;
}

/** Keeps the suggestion as a commitment; answers the commitment and the suggestion as kept. */
export async function keepSuggestion(
  context: EditContext,
  companyId: string,
  id: string,
  input: KeepInput = {},
) {
  const row = await waiting(context, companyId, id);
  const repository = context.db.forWorkspace(context.workspaceId);
  const kind = input.kind ?? row.kind;
  const text = input.text ?? row.text;
  const value =
    input.value !== undefined
      ? input.value
      : (valueOf(kind, text) ??
        (input.kind === undefined && input.text === undefined ? (row.value ?? null) : null));
  const commitmentId = newId("cmt");
  const decidedAt = context.now();
  const [inserted, updated] = await context.db.batch([
    repository.insert(
      accountCommitments,
      {
        id: commitmentId,
        companyId,
        kind,
        text,
        value,
        contactId: row.contactId,
        toAddress: row.toAddress,
        saidAt: row.saidAt,
        threadId: row.threadId,
        messageId: row.messageId,
        mailboxId: row.mailboxId,
        source: "extracted",
        changedBy: context.actor,
        dedupeKey: `${row.messageId}:suggestion:${row.id}`,
      },
      { ignoreConflicts: true },
    ),
    repository.update(
      accountCommitmentSuggestions,
      { status: "kept", decidedBy: context.actor, decidedAt, commitmentId },
      and(
        eq(accountCommitmentSuggestions.id, id),
        eq(accountCommitmentSuggestions.status, "suggested"),
      ),
    ),
  ]);
  const [commitment] = inserted;
  const [suggestion] = updated;
  if (commitment !== undefined && suggestion === undefined)
    // Dismissed by someone else in the same moment: their answer stands (CR-223).
    await repository.delete(accountCommitments, eq(accountCommitments.id, commitmentId));
  if (commitment === undefined || suggestion === undefined)
    throw new AppError(ACCOUNT_ERRORS.suggestionDecided);
  return { commitment, suggestion };
}

/** Dismisses the suggestion: it is never used, nor suggested again. */
export async function dismissSuggestion(context: EditContext, companyId: string, id: string) {
  await waiting(context, companyId, id);
  const [row] = await context.db
    .forWorkspace(context.workspaceId)
    .update(
      accountCommitmentSuggestions,
      { status: "dismissed", decidedBy: context.actor, decidedAt: context.now() },
      and(
        eq(accountCommitmentSuggestions.id, id),
        eq(accountCommitmentSuggestions.status, "suggested"),
      ),
    );
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.suggestionDecided);
  return row;
}
