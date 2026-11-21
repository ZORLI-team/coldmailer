/**
 * Resuming a mailbox the bounce rate paused (AC-F021-3, CR-045): the person
 * who connected it, or an Owner or Admin, asks its coordinator's
 * `resumeSends`, which commits `mailbox.resumed` (reason `manual`) and
 * starts the bounce window over. A mailbox that is not paused is left as it
 * is. Sends paused because the mailbox needs reconnecting stay paused: only
 * a reconnect lifts that.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { Viewer } from "../../platform/ownership/index.ts";
import { MAILBOX_HEALTH_ERRORS } from "./errors.ts";
import { listHealth, type HealthContext, type MailboxHealthView } from "./health.ts";

export async function resumeMailbox(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  correlationId: Id<"cor">,
): Promise<MailboxHealthView> {
  const before = (await listHealth(context, viewer)).find((view) => view.id === mailboxId);
  if (before === undefined) throw new AppError(CORE_ERRORS.notFound, { details: { mailboxId } });
  if (!before.mine && !viewer.isAdmin)
    throw new AppError(MAILBOX_HEALTH_ERRORS.resumeNotAllowed, { details: { mailboxId } });
  if (!before.sending.paused) return before;
  await coordinatorFor(context.coordinators, mailboxId).resumeSends({ correlationId });
  context.logger.info("mailbox sends resumed", { mailboxId });
  const after = (await listHealth(context, viewer)).find((view) => view.id === mailboxId);
  return after ?? before;
}
