/**
 * Rejecting an angle (AC-F041-1): the person picks a reason from a fixed
 * list (not a fit, wrong person, already a customer); the decision and
 * `angle.rejected` commit together. The proposals handler reads the
 * reasons back to suggest persona changes (AC-F041-2).
 */
import type { EventRuntime } from "../../events/runtime.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { Logger } from "@ce/core/logger";
import type { PersonaViewer } from "../personas/visible.ts";
import { decidableAngle } from "./approve.ts";
import { decisionOf } from "./detail.ts";
import { angleRejected, type RejectReason } from "./events.ts";
import { insertReviewQuery } from "./store.ts";

export interface DecisionContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly correlationId: string;
}

export async function rejectAngle(
  context: DecisionContext,
  member: PersonaViewer,
  input: { readonly contactId: string; readonly runId: string; readonly reason: RejectReason },
) {
  const { runtime, logger } = context;
  const angle = await decidableAngle(context, member, input.contactId, input.runId);
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const now = runtime.now();
  const fields = {
    contactId: angle.contactId,
    runId: angle.runId,
    companyId: angle.companyId,
    personaId: angle.personaId,
    personaVersion: angle.personaVersion,
    decision: "rejected" as const,
    reason: input.reason,
    edited: false,
    slots: null,
    sequenceId: null,
    mailboxId: null,
    enrollmentId: null,
    reviewedBy: member.userId,
    reviewedAt: now,
  };
  const events = { ...runtime, actor: member.userId, correlationId: context.correlationId };
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(insertReviewQuery(workspace, fields)),
    [angleRejected(events, member.workspaceId, angle, input.reason)],
    logger,
  );
  logger.info("angle rejected", { contactId: angle.contactId, reason: input.reason });
  return decisionOf({ ...fields, workspaceId: member.workspaceId, createdAt: now, updatedAt: now });
}
