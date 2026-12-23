/**
 * The pacing changes others react to, each committed with its event to the
 * outbox of the mailbox's workspace and sent (CL-ARCH-06):
 * `mailbox.paused` when a limit pauses the mailbox (reason `bounce_rate`, or
 * `refusal_rate` and `complaint_rate` in version 2, CR-169), which is how its
 * owner is told (the notifications feature, T-038, turns it into a
 * notification), or (reason `manual`, CR-168) when a person pauses it, and
 * `mailbox.resumed` (reason `manual`) when a person resumes it.
 */
import { commitAndDispatch } from "../../../events/publish.ts";
import { COORDINATOR_EVENTS, mailboxEvent } from "../events.ts";
import type { TransitionContext } from "../transitions.ts";
import type { PacingIdentity, PauseReason } from "./state.ts";

async function commitOne(
  context: TransitionContext,
  identity: PacingIdentity,
  type: (typeof COORDINATOR_EVENTS)["paused" | "resumed"],
  payload: Record<string, unknown>,
  version = 1,
): Promise<void> {
  const { runtime, logger, cause } = context;
  const event = mailboxEvent(runtime, identity, cause, type, payload, version);
  const uow = runtime.db.forWorkspace(identity.workspaceId).unitOfWork();
  await commitAndDispatch(runtime, uow, [event], logger);
}

export function pausedByLimit(
  context: TransitionContext,
  identity: PacingIdentity,
  reason: PauseReason,
): Promise<void> {
  context.logger.warn("mailbox paused: too many of its emails failed", {
    mailboxId: identity.mailboxId,
    reason,
  });
  const version = reason === "bounce_rate" ? 1 : 2;
  return commitOne(context, identity, COORDINATOR_EVENTS.paused, { reason }, version);
}

export function pausedByPerson(
  context: TransitionContext,
  identity: PacingIdentity,
): Promise<void> {
  return commitOne(context, identity, COORDINATOR_EVENTS.paused, { reason: "manual" }, 2);
}

export function resumedByPerson(
  context: TransitionContext,
  identity: PacingIdentity,
): Promise<void> {
  return commitOne(context, identity, COORDINATOR_EVENTS.resumed, { reason: "manual" });
}
