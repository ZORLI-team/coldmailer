/**
 * Reading a mailbox now (CR-163) instead of at its next poll: its
 * coordinator runs the same sync a push does (`syncNow`), one read at a
 * time, from where the last one stopped. A read that failed is not thrown:
 * the answer's `reading` says since when and with what code.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { Viewer } from "../../platform/ownership/index.ts";
import {
  listHealth,
  type HealthContext,
  type HealthStatus,
  type MailboxHealthView,
} from "../mailbox-health/health.ts";
import { mailboxFor } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";

const READABLE: readonly HealthStatus[] = ["connected", "degraded"];

export async function syncMailboxNow(
  context: HealthContext,
  viewer: Viewer,
  mailboxId: Id<"mbx">,
  correlationId: Id<"cor">,
): Promise<MailboxHealthView> {
  await mailboxFor(context.runtime.db, viewer, mailboxId);
  const view = async () =>
    (await listHealth(context, viewer)).find((mailbox) => mailbox.id === mailboxId);
  const before = await view();
  if (before === undefined || !READABLE.includes(before.status))
    throw new AppError(MAILBOX_TOOL_ERRORS.notRead, {
      details: { mailboxId, status: before?.status ?? null },
    });
  const stub = coordinatorFor(context.coordinators, mailboxId);
  // A mailbox whose schedule never started (it does at connect) starts it here.
  await stub.startSync({ mailboxId, workspaceId: viewer.workspaceId });
  await stub.syncNow({ correlationId });
  context.logger.info("mailbox read on demand", { mailboxId });
  return (await view()) ?? before;
}
