/**
 * Sends one notification for one handled event (AC-F031-1): to each
 * recipient through BuildBase, which applies their preferences
 * (AC-F031-2). Each try is recorded as
 * `notification.sent` in the handler's batch; delivery marks keep a retried
 * event from sending twice. Nothing is sent for a workspace that is archived
 * or was never provisioned.
 */
import type { EventEnvelope } from "@ce/core/events";
import { parseId } from "@ce/core/ids";
import type { NotificationData } from "../../platform/buildbase/index.ts";
import { workspaceRecord } from "../../platform/provisioning/index.ts";
import type { HandlerContext } from "../../events/registry.ts";
import type { NotifyDeps } from "./deps.ts";
import { buildBaseEventOf, type NotificationKind } from "./kinds.ts";
import { markKey, type DeliveryOutcome } from "./marks.ts";

export const NOTIFICATION_SENT = "notification.sent";
/** The one channel: BuildBase, which sends email and push. */
const CHANNEL = "buildbase";

/** Who is told: named people (the workspace's admins when there is none), the admins, or the instance's admins. */
export type Audience =
  | { readonly kind: "people"; readonly userIds: readonly (string | null)[] }
  | { readonly kind: "admins" }
  | { readonly kind: "instance_admins" };

export interface Notification {
  readonly kind: NotificationKind;
  readonly audience: Audience;
  readonly data: NotificationData;
}

export interface Delivery {
  readonly event: EventEnvelope;
  readonly context: HandlerContext;
  readonly deps: NotifyDeps;
  /** The handler's name, part of each delivery mark. */
  readonly handler: string;
}

type Target = { readonly workspace: string } | { readonly instance: true };

const NOT_REACHED: DeliveryOutcome = { sent: false, email: false, push: false, reason: null };

async function targetOf(delivery: Delivery): Promise<Target | null> {
  const { event, deps } = delivery;
  if (event.workspaceId === null) return { instance: true };
  const stored = await workspaceRecord(deps.db, parseId(event.workspaceId, "ws"));
  if (stored?.record.status !== "active") return null;
  return { workspace: stored.record.buildBaseWorkspaceId };
}

async function recipientsOf(
  delivery: Delivery,
  target: Target,
  audience: Audience,
): Promise<string[]> {
  const { deps } = delivery;
  if ("instance" in target || audience.kind === "instance_admins")
    return [...new Set(await deps.instanceAdmins())];
  const named = audience.kind === "people" ? audience.userIds : [];
  const people = named.filter((id): id is string => id !== null && id !== "");
  if (people.length > 0) return [...new Set(people)];
  return await deps.notifier.admins(target.workspace);
}

async function once(
  delivery: Delivery,
  recipient: string,
  attempt: () => Promise<DeliveryOutcome>,
): Promise<DeliveryOutcome> {
  const { deps, event, handler } = delivery;
  const key = markKey({ handler, eventId: event.id, channel: CHANNEL, recipient });
  const marked = await deps.marks.read(key);
  if (marked !== null) return marked;
  const outcome = await attempt();
  await deps.marks.write(key, outcome);
  return outcome;
}

function record(
  delivery: Delivery,
  notification: Notification,
  recipientId: string,
  outcome: DeliveryOutcome,
): void {
  const { context, event } = delivery;
  context.emit(
    context.followUp(NOTIFICATION_SENT, {
      subject: event.subject,
      payload: { notification: notification.kind, channel: CHANNEL, recipientId, ...outcome },
    }),
  );
  context.logger.info("notification sent", {
    notification: notification.kind,
    channel: CHANNEL,
    sent: outcome.sent,
    reason: outcome.reason,
  });
}

async function toPerson(
  delivery: Delivery,
  notification: Notification,
  target: Target,
  userId: string,
): Promise<void> {
  const { notifier } = delivery.deps;
  const outcome = await once(delivery, userId, async () => {
    const workspaceId =
      "workspace" in target ? target.workspace : await notifier.workspaceOf(userId);
    if (workspaceId === null) return { ...NOT_REACHED, reason: "no_workspace" };
    return await notifier.send({
      workspaceId,
      event: buildBaseEventOf(notification.kind),
      userId,
      data: notification.data,
    });
  });
  record(delivery, notification, userId, outcome);
}

export async function deliver(delivery: Delivery, notification: Notification): Promise<void> {
  const target = await targetOf(delivery);
  if (target === null) {
    delivery.context.logger.info("notification skipped: workspace not active", {
      notification: notification.kind,
    });
    return;
  }
  for (const userId of await recipientsOf(delivery, target, notification.audience))
    await toPerson(delivery, notification, target, userId);
}
