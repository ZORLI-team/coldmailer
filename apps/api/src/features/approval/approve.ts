/**
 * Approving a draft and undoing the approval (AC-F030-1 to AC-F030-3;
 * docs/REFERENCE.md, Approval). Approval locks the draft (`approved`) at the
 * version the approver saw, stores who approved it, when, and the
 * edited-versus-drafted difference, and emits `draft.approved`, whose
 * handler sets an UNDO_WINDOW_SECONDS timer on the mailbox's coordinator.
 * Until the timer fires, undo gives the draft back to Needs approval; after
 * it, the reply is sent (`release.ts`, `send-reply.ts`).
 *
 * A draft has one live approval (a unique index), so two approvers at once
 * cannot both approve; the draft's row changes only from the state and
 * version read, and a change that did not apply is answered 409 before its
 * event is dispatched (its approval is cancelled first, so nothing acts on it).
 */
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import type { EventInput } from "@ce/core/events";
import { parseEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  and,
  auditLog,
  draftApprovals,
  draftReminders,
  drafts,
  eq,
  gt,
  outboxEvents,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { dispatchCommitted } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { authorizeApproval, type Approver } from "./access.ts";
import { isEdited, wordDiff } from "./diff.ts";
import { APPROVAL_ERRORS } from "./errors.ts";
import { draftEvent, type EventScope } from "./events.ts";
import { waitingAgain } from "./reminders.ts";
import type { TextChecker } from "./written.ts";
import {
  draftedVersion,
  findDraft,
  liveApproval,
  versionOf,
  type ApprovalRow,
  type DraftRow,
} from "./store.ts";

export interface ApprovalContext {
  readonly runtime: EventRuntime;
  readonly approver: Approver;
  readonly correlationId: string;
  readonly logger: Logger;
  /** Set when a person's agent made the request: the text it writes gets drafting's checks. */
  readonly agentText?: TextChecker | undefined;
}

export function scopeOf(context: ApprovalContext): EventScope {
  return {
    runtime: context.runtime,
    workspaceId: context.approver.viewer.workspaceId,
    actor: context.approver.viewer.userId,
    correlationId: context.correlationId,
  };
}

/** The draft, after checking the approver may act on its mailbox. */
export async function draftFor(context: ApprovalContext, draftId: string): Promise<DraftRow> {
  const { runtime, approver } = context;
  const draft = await findDraft(runtime.db.forWorkspace(approver.viewer.workspaceId), draftId);
  await authorizeApproval(runtime.db, approver, draft.mailboxId, draft.threadId);
  return draft;
}

export function auditRow(
  context: ApprovalContext,
  action: string,
  draft: DraftRow,
  change: { before: Record<string, unknown>; after: Record<string, unknown> },
) {
  return context.runtime.db.forWorkspace(context.approver.viewer.workspaceId).insert(auditLog, {
    actor: context.approver.viewer.userId,
    action,
    subject: `draft:${draft.id}`,
    before: change.before,
    after: change.after,
    correlationId: context.correlationId,
  });
}

/** Rows a batch's statement changed (an update or insert with `returning`). */
export function changed(results: readonly unknown[], at: number): number {
  const rows = results[at];
  return Array.isArray(rows) ? rows.length : 0;
}

/**
 * Takes back an event whose state change did not apply (the row changed
 * between the read and the batch), before it is dispatched or swept.
 */
export function retract(repository: ScopedRepository, eventId: string) {
  return repository.delete(outboxEvents, eq(outboxEvents.id, eventId));
}

export async function dispatchAll(
  context: ApprovalContext,
  events: readonly EventInput[],
): Promise<void> {
  await dispatchCommitted(
    context.runtime,
    events.map((event) => parseEvent(event)),
    context.logger,
  );
}

export interface Approved {
  readonly draft: DraftRow;
  readonly approval: ApprovalRow;
}

/** Approves `version` of the draft; it is sent when the undo window closes. */
export async function approveDraft(
  context: ApprovalContext,
  request: { draftId: string; version: number },
): Promise<Approved> {
  const { runtime, approver } = context;
  const workspaceId = approver.viewer.workspaceId;
  const repository = runtime.db.forWorkspace(workspaceId);
  const draft = await draftFor(context, request.draftId);
  if (draft.status !== "needs_approval")
    throw new AppError(APPROVAL_ERRORS.notWaiting, { details: { status: draft.status } });
  if (draft.version !== request.version)
    throw new AppError(APPROVAL_ERRORS.versionChanged, { details: { version: draft.version } });
  const current = await versionOf(repository, draft.id, draft.version);
  if (current === null)
    throw new AppError(APPROVAL_ERRORS.notWaiting, { details: { status: draft.status } });
  const drafted = await draftedVersion(repository, draft.id, draft.version);
  const diff = wordDiff(drafted?.body ?? "", current.body);
  const edited = drafted === null || isEdited(diff);
  const now = runtime.now();
  const sendAt = now + UNDO_WINDOW_SECONDS * MS_PER_SECOND;
  const event = draftEvent(scopeOf(context), "draft.approved", draft, {
    version: draft.version,
    sendAt,
    edited,
  });
  const approval: Row<typeof draftApprovals> = {
    workspaceId,
    createdAt: now,
    updatedAt: now,
    id: event.id,
    draftId: draft.id,
    threadId: draft.threadId,
    mailboxId: draft.mailboxId,
    version: draft.version,
    draftedVersion: drafted?.version ?? null,
    edited,
    diff,
    state: "pending",
    approvedBy: approver.viewer.userId,
    approvedAt: now,
    sendAt,
    undoneBy: null,
    undoneAt: null,
    releasedAt: null,
    sentAt: null,
    messageId: null,
    outcomeCode: null,
  };
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      drafts,
      { status: "approved", statusReason: null },
      and(
        eq(drafts.id, draft.id),
        eq(drafts.version, draft.version),
        eq(drafts.status, "needs_approval"),
      ),
    ),
  );
  uow.add(repository.insert(draftApprovals, approval));
  uow.add(runtime.db.forInstance().delete(draftReminders, eq(draftReminders.draftId, draft.id)));
  uow.add(
    auditRow(context, "draft.approved", draft, {
      before: { status: draft.status, version: draft.version },
      after: { status: "approved", version: draft.version, sendAt, edited },
    }),
  );
  uow.emit(event);
  let results: unknown[];
  try {
    results = await uow.commit();
  } catch (error) {
    // The live-approval index: someone approved the draft a moment ago.
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(APPROVAL_ERRORS.notWaiting, {
        cause: error,
        details: { draftId: draft.id },
      });
    throw error;
  }
  if (changed(results, 0) === 0) {
    await runtime.db.batch([
      repository.update(draftApprovals, { state: "cancelled" }, eq(draftApprovals.id, event.id)),
      retract(repository, event.id),
      // The batch ended the reminders of a draft that waits on, at its new version (CR-220).
      ...(await waitingAgain(runtime, context.logger, draft, now)),
    ]);
    throw new AppError(APPROVAL_ERRORS.versionChanged, { details: { draftId: draft.id } });
  }
  await dispatchAll(context, [event]);
  context.logger.info("approval.approved", { edited, version: draft.version });
  return { draft: { ...draft, status: "approved", statusReason: null }, approval };
}

/** Undoes the draft's approval while its undo window is open (AC-F030-2). */
export async function undoApproval(context: ApprovalContext, draftId: string): Promise<DraftRow> {
  const { runtime, approver } = context;
  const repository = runtime.db.forWorkspace(approver.viewer.workspaceId);
  const draft = await draftFor(context, draftId);
  const approval = await liveApproval(repository, draft.id);
  const now = runtime.now();
  if (draft.status !== "approved" || approval?.state !== "pending" || approval.sendAt <= now)
    throw new AppError(APPROVAL_ERRORS.undoClosed, { details: { status: draft.status } });
  const undone = and(eq(draftApprovals.id, approval.id), eq(draftApprovals.state, "undone"));
  const results = await runtime.db.batch([
    repository.update(
      draftApprovals,
      { state: "undone", undoneBy: approver.viewer.userId, undoneAt: now },
      and(
        eq(draftApprovals.id, approval.id),
        eq(draftApprovals.state, "pending"),
        gt(draftApprovals.sendAt, now),
      ),
    ),
    repository.update(
      drafts,
      { status: "needs_approval", statusReason: null },
      and(
        eq(drafts.id, draft.id),
        eq(drafts.status, "approved"),
        repository.exists(draftApprovals, undone),
      ),
    ),
  ]);
  if (results[0].length === 0)
    throw new AppError(APPROVAL_ERRORS.undoClosed, { details: { status: "sending" } });
  await runtime.db.batch([
    auditRow(context, "draft.approval_undone", draft, {
      before: { status: "approved", version: draft.version },
      after: { status: "needs_approval", version: draft.version },
    }),
    ...(await waitingAgain(runtime, context.logger, draft, now)),
  ]);
  context.logger.info("approval.undone", { version: draft.version });
  return { ...draft, status: "needs_approval", statusReason: null };
}
