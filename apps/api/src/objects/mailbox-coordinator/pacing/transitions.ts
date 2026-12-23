/**
 * The pacing changes others react to, each committed with its event to the
 * outbox of the mailbox's workspace and sent (CL-ARCH-06):
 * `mailbox.paused` (reason `bounce_rate`) when the bounce rate pauses the
 * mailbox, which is how its owner is told (the notifications feature, T-038,
 * turns it into a notification) or (reason `manual`, CR-168) when a person
 * pauses it, and `mailbox.resumed` (reason `manual`) when a person resumes it.
 */
import { commitAndDispatch } from "../../../events/publish.ts";
import { COORDINATOR_EVENTS, mailboxEvent } from "../events.ts";
import type { TransitionContext } from "../transitions.ts";
import type { PacingIdentity } from "./state.ts";

async function commitOne(
  context: TransitionContext,
  identity: PacingIdentity,
  type: (typeof COORDINATOR_EVENTS)["paused" | "resumed"],
  payload: Record<string, unknown>,
): Promise<void> {
  const { runtime, logger, cause } = context;
  const event = mailboxEvent(runtime, identity, cause, type, payload);
  const uow = runtime.db.forWorkspace(identity.workspaceId).unitOfWork();
  await commitAndDispatch(runtime, uow, [event], logger);
}

export function pausedForBounces(
  context: TransitionContext,
  identity: PacingIdentity,
): Promise<void> {
  context.logger.warn("mailbox paused: bounce rate above the limit", {
    mailboxId: identity.mailboxId,
  });
  return commitOne(context, identity, COORDINATOR_EVENTS.paused, { reason: "bounce_rate" });
}

export function pausedByPerson(
  context: TransitionContext,
  identity: PacingIdentity,
): Promise<void> {
  return commitOne(context, identity, COORDINATOR_EVENTS.paused, { reason: "manual" });
}

export function resumedByPerson(
  context: TransitionContext,
  identity: PacingIdentity,
): Promise<void> {
  return commitOne(context, identity, COORDINATOR_EVENTS.resumed, { reason: "manual" });
}
