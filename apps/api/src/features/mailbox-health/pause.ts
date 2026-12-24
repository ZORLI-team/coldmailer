/**
 * Pausing a mailbox's sends (CR-168) and resuming a paused one (AC-F021-3,
 * CR-045): the person who connected it, or an Owner or Admin, asks its
 * coordinator's `pauseSends` or `resumeSends`, which commit `mailbox.paused`
 * or `mailbox.resumed` (reason `manual`). A mailbox already in the asked
 * state is left as it is. Sends paused because the mailbox needs
 * reconnecting stay paused: only a reconnect lifts that.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { Viewer } from "../../platform/ownership/index.ts";
import { MAILBOX_HEALTH_ERRORS } from "./errors.ts";
import { listHealth, type HealthContext, type MailboxHealthView } from "./health.ts";

type NotAllowed = (typeof MAILBOX_HEALTH_ERRORS)[keyof typeof MAILBOX_HEALTH_ERRORS];

export async function find(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
): Promise<MailboxHealthView | undefined> {
  return (await listHealth(context, viewer)).find((view) => view.id === mailboxId);
}

/** The mailbox, when `viewer` may pause and resume it; else an AppError. */
async function changeable(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  notAllowed: NotAllowed,
): Promise<MailboxHealthView> {
  const mailbox = await find(context, viewer, mailboxId);
  if (mailbox === undefined) throw new AppError(CORE_ERRORS.notFound, { details: { mailboxId } });
  if (!mailbox.mine && !viewer.isAdmin) throw new AppError(notAllowed, { details: { mailboxId } });
  return mailbox;
}

export async function pauseMailbox(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  correlationId: Id<"cor">,
): Promise<MailboxHealthView> {
  const { pauseNotAllowed } = MAILBOX_HEALTH_ERRORS;
  const before = await changeable(context, viewer, mailboxId, pauseNotAllowed);
  if (before.sending.paused) return before;
  const { workspaceId } = viewer;
  const coordinator = coordinatorFor(context.coordinators, mailboxId);
  await coordinator.pauseSends({ mailboxId, workspaceId, correlationId });
  context.logger.info("mailbox sends paused", { mailboxId });
  return (await find(context, viewer, mailboxId)) ?? before;
}

export async function resumeMailbox(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  correlationId: Id<"cor">,
): Promise<MailboxHealthView> {
  const { resumeNotAllowed } = MAILBOX_HEALTH_ERRORS;
  const before = await changeable(context, viewer, mailboxId, resumeNotAllowed);
  if (!before.sending.paused) return before;
  await coordinatorFor(context.coordinators, mailboxId).resumeSends({ correlationId });
  context.logger.info("mailbox sends resumed", { mailboxId });
  return (await find(context, viewer, mailboxId)) ?? before;
}
