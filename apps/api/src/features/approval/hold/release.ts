/**
 * The undo window closed (AC-F030-2): inside the mailbox's coordinator, a
 * due hold releases its approval. In one batch the approval moves from
 * `pending` to `released`, the draft from `approved` to `sending`, and
 * `draft.released` is emitted (caused by `draft.approved`, same correlation
 * id); its handler sends the reply (`send-reply.ts`). An approval that was
 * undone or cancelled in the meantime releases nothing, and an event whose
 * change did not apply is taken back before it is dispatched. A hold whose
 * release keeps failing is given up (`giveUpHeld`): the approval fails and
 * the draft waits for its approver again, reminders and all (CR-139).
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, draftApprovals, drafts, eq, lte } from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import { dispatchCommitted } from "../../../events/publish.ts";
import { parseEvent } from "@ce/core/events";
import { changed, retract } from "../approve.ts";
import { draftEvent } from "../events.ts";
import { SYSTEM_ACTOR, waitingAgain } from "../reminders.ts";
import { findApproval, findDraft } from "../store.ts";
import type { ReplyHold } from "./holds.ts";

export interface ReleaseContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
}

export type Released =
  | { readonly outcome: "released" | "stale" }
  /** The approval's send time moved later (a deferred send): hold it until then. */
  | { readonly outcome: "later"; readonly at: number };

export async function releaseHeld(context: ReleaseContext, hold: ReplyHold): Promise<Released> {
  const { runtime, logger } = context;
  const now = runtime.now();
  const repository = runtime.db.forWorkspace(hold.workspaceId);
  const approval = await findApproval(repository, hold.approvalId);
  if (approval?.state !== "pending") return { outcome: "stale" };
  if (approval.sendAt > now) return { outcome: "later", at: approval.sendAt };
  const draft = await findDraft(repository, approval.draftId);
  const event = draftEvent(
    {
      runtime,
      workspaceId: hold.workspaceId,
      actor: SYSTEM_ACTOR,
      correlationId: hold.correlationId,
      causationId: approval.id as Id<"evt">,
    },
    "draft.released",
    draft,
    { version: approval.version, approvalId: approval.id },
  );
  const released = and(eq(draftApprovals.id, approval.id), eq(draftApprovals.state, "released"));
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      draftApprovals,
      { state: "released", releasedAt: now },
      and(
        eq(draftApprovals.id, approval.id),
        eq(draftApprovals.state, "pending"),
        lte(draftApprovals.sendAt, now),
      ),
    ),
  );
  uow.add(
    repository.update(
      drafts,
      { status: "sending" },
      and(
        eq(drafts.id, draft.id),
        eq(drafts.status, "approved"),
        eq(drafts.version, approval.version),
        repository.exists(draftApprovals, released),
      ),
    ),
  );
  uow.emit(event);
  const results = await uow.commit();
  if (changed(results, 0) === 0 || changed(results, 1) === 0) {
    await runtime.db.batch([retract(repository, event.id)]);
    logger.warn("approval release did not apply", { draftId: draft.id });
    return { outcome: "stale" };
  }
  await dispatchCommitted(runtime, [parseEvent(event)], logger);
  logger.info("approval.released", { draftId: draft.id, version: approval.version });
  return { outcome: "released" };
}

/** The code a given-up approval fails with. */
export const RELEASE_FAILED = "approval.release_failed";

export async function giveUpHeld(context: ReleaseContext, hold: ReplyHold): Promise<void> {
  const { runtime, logger } = context;
  const repository = runtime.db.forWorkspace(hold.workspaceId);
  const approval = await findApproval(repository, hold.approvalId);
  if (approval?.state !== "pending") return;
  // The draft is not read: reading it may be what keeps failing.
  const draft = { id: approval.draftId, workspaceId: hold.workspaceId };
  await runtime.db.batch([
    repository.update(
      draftApprovals,
      { state: "failed", outcomeCode: RELEASE_FAILED },
      and(eq(draftApprovals.id, approval.id), eq(draftApprovals.state, "pending")),
    ),
    repository.update(
      drafts,
      { status: "needs_approval", statusReason: "send_failed" },
      and(eq(drafts.id, draft.id), eq(drafts.status, "approved")),
    ),
    ...waitingAgain(runtime, draft, runtime.now()),
  ]);
  logger.error("approved reply given up after its retries", { draftId: draft.id });
}
