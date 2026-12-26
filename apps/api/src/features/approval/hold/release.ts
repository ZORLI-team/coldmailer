/**
 * The undo window closed (AC-F030-2): inside the mailbox's coordinator, a
 * due hold releases its approval. In one batch the approval moves from
 * `pending` to `released`, the draft from `approved` to `sending`, and
 * `draft.released` is emitted (caused by `draft.approved`, same correlation
 * id); its handler sends the reply (`send-reply.ts`). Each change applies
 * only with the other, so an approval is never released for a draft that
 * no longer waits at its version (CR-139). An approval that was undone or
 * cancelled in the meantime releases nothing, and an event whose change
 * did not apply is taken back before it is dispatched. An approval whose
 * draft moved on (rewritten, discarded) is cancelled, so it no longer
 * blocks the draft's next approval (CR-139). A hold whose
 * release keeps failing is given up (`giveUpHeld`): the approval fails and
 * the draft waits for its approver again, reminders and all (CR-139).
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, draftApprovals, drafts, eq, lte, not } from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import { dispatchCommitted } from "../../../events/publish.ts";
import { parseEvent } from "@ce/core/events";
import { MS_PER_SECOND } from "@ce/core/time";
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

/** How soon a hold is looked at again while its reply is being sent. */
const RELEASED_RETRY_MS = (RETRY_DELAYS_SECONDS[0] ?? 0) * MS_PER_SECOND;

export async function releaseHeld(context: ReleaseContext, hold: ReplyHold): Promise<Released> {
  const { runtime, logger } = context;
  const now = runtime.now();
  const repository = runtime.db.forWorkspace(hold.workspaceId);
  const approval = await findApproval(repository, hold.approvalId);
  // Being sent: a send put off to a later slot has placed this hold, and says so
  // on the approval in a moment. Letting go now would leave it held by nothing (CR-220).
  if (approval?.state === "released") return { outcome: "later", at: now + RELEASED_RETRY_MS };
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
  const due = and(
    eq(draftApprovals.id, approval.id),
    eq(draftApprovals.state, "pending"),
    lte(draftApprovals.sendAt, now),
  );
  const draftAt = (status: "approved" | "sending") =>
    and(eq(drafts.id, draft.id), eq(drafts.status, status), eq(drafts.version, approval.version));
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      drafts,
      { status: "sending" },
      and(draftAt("approved"), repository.exists(draftApprovals, due)),
    ),
  );
  uow.add(
    repository.update(
      draftApprovals,
      { state: "released", releasedAt: now },
      and(due, repository.exists(drafts, draftAt("sending"))),
    ),
  );
  uow.emit(event);
  const results = await uow.commit();
  if (changed(results, 0) === 0 || changed(results, 1) === 0) {
    await runtime.db.batch([
      retract(repository, event.id),
      repository.update(
        draftApprovals,
        { state: "cancelled" },
        and(
          eq(draftApprovals.id, approval.id),
          eq(draftApprovals.state, "pending"),
          not(repository.exists(drafts, draftAt("approved"))),
        ),
      ),
    ]);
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
    ...(await waitingAgain(runtime, logger, draft, runtime.now())),
  ]);
  logger.error("approved reply given up after its retries", { draftId: draft.id });
}
