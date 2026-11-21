/**
 * Acting on what Graph POSTs (AC-F044-2, AC-F044-3). A notification is
 * trusted only when it names a subscription this server keeps and brings
 * back that subscription's clientState (compared by hash, in constant
 * time); a body with no trusted notification is refused and logged
 * (CL-SEC-03). A change notification wakes the mailbox's sync with
 * `mail.notification_received`, which reads from the stored delta position
 * (the notification's own content is not trusted). A lifecycle event gets
 * its recovery: `reauthorizationRequired` marks the subscription for the
 * keeper to reauthorize at once, `subscriptionRemoved` for it to make a new
 * one and wakes the sync, `missed` wakes the sync.
 */
import { AppError, toAppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import {
  clientStateMatches,
  GRAPH_ERRORS,
  lifecycleRecovery,
  parseGraphNotifications,
  type GraphNotification,
} from "@ce/adapters/mail/graph";
import { commitAndDispatch } from "../../../../events/publish.ts";
import type { EventRuntime } from "../../../../events/runtime.ts";
import { usableMailbox } from "../../../../features/mailboxes/index.ts";
import type { GraphNotificationReceipt } from "./schemas.ts";
import { recordBySubscription, saveRecord, type SubscriptionRecord } from "./store.ts";

export const GRAPH_WEBHOOK_ACTOR = "graph_webhook";

export interface NotificationRequest {
  readonly runtime: EventRuntime;
  readonly kv: KVNamespace;
  readonly logger: Logger;
  readonly correlationId: string;
  readonly body: unknown;
}

async function trusted(
  kv: KVNamespace,
  notification: GraphNotification,
): Promise<SubscriptionRecord | null> {
  const record = await recordBySubscription(kv, notification.subscriptionId);
  if (record?.clientStateHash == null) return null;
  return (await clientStateMatches(record.clientStateHash, notification.clientState))
    ? record
    : null;
}

/** Wakes the mailbox's sync; false when the mailbox may not sync. */
async function wake(request: NotificationRequest, record: SubscriptionRecord): Promise<boolean> {
  const { runtime, logger, correlationId } = request;
  try {
    await usableMailbox(runtime.db, record.workspaceId, record.mailboxId);
  } catch (error) {
    const { code } = toAppError(error);
    logger.info("graph notification for a mailbox that does not sync", {
      mailboxId: record.mailboxId,
      code,
    });
    return false;
  }
  const event = createEvent(
    getEvent("mail.notification_received", 1),
    {
      workspaceId: record.workspaceId,
      subject: `mailbox:${record.mailboxId}`,
      actor: GRAPH_WEBHOOK_ACTOR,
      correlationId,
      payload: { mailboxId: record.mailboxId, provider: "microsoft", source: "push" },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const uow = runtime.db.forWorkspace(record.workspaceId).unitOfWork();
  await commitAndDispatch(runtime, uow, [event], logger);
  return true;
}

export async function receiveNotifications(
  request: NotificationRequest,
): Promise<GraphNotificationReceipt> {
  const notifications = parseGraphNotifications(request.body);
  const toWake = new Map<string, SubscriptionRecord>();
  let refused = 0;
  let recovering = 0;
  for (const notification of notifications) {
    const record = await trusted(request.kv, notification);
    if (record === null) {
      refused += 1;
      continue;
    }
    if (notification.kind === "change") {
      toWake.set(record.mailboxId, record);
      continue;
    }
    const recovery = lifecycleRecovery(notification.event);
    request.logger.info("graph lifecycle event", {
      mailboxId: record.mailboxId,
      event: notification.event,
    });
    if (recovery.subscription !== "keep") {
      await saveRecord(request.kv, {
        ...record,
        action: recovery.subscription,
        dueAt: request.runtime.now(),
      });
      recovering += 1;
    }
    if (recovery.readNow) toWake.set(record.mailboxId, record);
  }
  if (refused > 0) request.logger.warn("graph notifications refused", { refused });
  if (refused === notifications.length)
    throw new AppError(GRAPH_ERRORS.notificationUnverified, { details: { refused } });
  let woken = 0;
  for (const record of toWake.values()) if (await wake(request, record)) woken += 1;
  return { received: true, woken, recovering, ignored: toWake.size - woken };
}
