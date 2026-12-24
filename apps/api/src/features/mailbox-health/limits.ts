/**
 * A mailbox's own bounce limits (CR-183): a workspace admin gives one
 * mailbox its own bounce rate, its own fewest bounces, or both; blank ones
 * follow the workspace's `sending` setting. The rate stays within the
 * instance's limit, as the workspace's does, and each change is audited.
 * New limits are read at the next bounce: a paused mailbox stays paused.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { auditLog, eq, mailboxBounceLimits } from "@ce/db";
import type { Viewer } from "../../platform/ownership/index.ts";
import { SETTINGS_ERRORS } from "../../platform/settings/index.ts";
import type { BounceLimits } from "../send/bounce-limits.ts";
import { sendingPolicy } from "../send/settings.ts";
import type { HealthContext, MailboxHealthView } from "./health.ts";
import { find } from "./pause.ts";

export async function saveBounceLimits(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  input: BounceLimits,
  correlationId: Id<"cor">,
): Promise<MailboxHealthView> {
  const { runtime, logger } = context;
  const before = await find(context, viewer, mailboxId);
  if (before === undefined) throw new AppError(CORE_ERRORS.notFound, { details: { mailboxId } });
  const { highestBounceRate } = await sendingPolicy(runtime, logger, viewer.workspaceId);
  if (input.pauseRate !== null && input.pauseRate > highestBounceRate)
    throw new AppError(SETTINGS_ERRORS.overLimit, { details: { fields: ["pauseRate"] } });
  const { pauseRate, pauseMin } = input;
  const own = before.sending.ownLimits;
  if (own.pauseRate === pauseRate && own.pauseMin === pauseMin) return before;
  const workspace = runtime.db.forWorkspace(viewer.workspaceId);
  const remove = workspace.delete(
    mailboxBounceLimits,
    eq(mailboxBounceLimits.mailboxId, mailboxId),
  );
  const audit = workspace.insert(auditLog, {
    actor: viewer.userId,
    action: "mailbox.bounce_limits_changed",
    subject: `mailbox:${mailboxId}`,
    before: { ...own },
    after: { pauseRate, pauseMin },
    correlationId,
  });
  await runtime.db.batch(
    pauseRate === null && pauseMin === null
      ? [remove, audit]
      : [
          remove,
          workspace.insert(mailboxBounceLimits, {
            mailboxId,
            pauseRate,
            pauseMin,
            updatedBy: viewer.userId,
          }),
          audit,
        ],
  );
  logger.info("mailbox bounce limits saved", { mailboxId });
  return (await find(context, viewer, mailboxId)) ?? before;
}
