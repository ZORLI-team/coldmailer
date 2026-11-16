/**
 * Sends one notification for one handled event (AC-F031-1): to each
 * recipient through BuildBase, which applies their preferences
 * (AC-F031-2), and for the kinds in SLACK_KINDS to the workspace's Slack
 * webhook when one is saved (AC-F031-3). Each try is recorded as
 * `notification.sent` in the handler's batch; delivery marks keep a retried
 * event from sending twice. Nothing is sent for a workspace that is archived
 * or was never provisioned.
 */
import type { Notice } from "@ce/adapters/integrations/slack";
import type { EventEnvelope } from "@ce/core/events";
import { parseId } from "@ce/core/ids";
import type { NotificationData } from "../../platform/buildbase/index.ts";
import { workspaceRecord } from "../../platform/provisioning/index.ts";
import type { HandlerContext } from "../../events/registry.ts";
import type { NotifyDeps } from "./deps.ts";
import { buildBaseEventOf, SLACK_KINDS, type NotificationKind } from "./kinds.ts";
import { markKey, type DeliveryOutcome } from "./marks.ts";

export const NOTIFICATION_SENT = "notification.sent";

/** Who is told: named people (the workspace's admins when there is none), the admins, or the instance's admins. */
export type Audience =
  | { readonly kind: "people"; readonly userIds: readonly (string | null)[] }
  | { readonly kind: "admins" }
  | { readonly kind: "instance_admins" };

export interface Notification {
  readonly kind: NotificationKind;
  readonly audience: Audience;
  readonly data: NotificationData;
  /** The notice for the workspace's Slack, or null to keep this one off Slack. */
  readonly slack: Notice | null;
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
  channel: string,
  recipient: string,
  attempt: () => Promise<DeliveryOutcome | null>,
): Promise<DeliveryOutcome | null> {
  const { deps, event, handler } = delivery;
  const key = markKey({ handler, eventId: event.id, channel, recipient });
  const marked = await deps.marks.read(key);
  if (marked !== null) return marked;
  const outcome = await attempt();
  if (outcome !== null) await deps.marks.write(key, outcome);
  return outcome;
}

function record(
  delivery: Delivery,
  notification: Notification,
  channel: "buildbase" | "slack",
  recipientId: string | null,
  outcome: DeliveryOutcome,
): void {
  const { context, event } = delivery;
  context.emit(
    context.followUp(NOTIFICATION_SENT, {
      subject: event.subject,
      payload: { notification: notification.kind, channel, recipientId, ...outcome },
    }),
  );
  context.logger.info("notification sent", {
    notification: notification.kind,
    channel,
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
  const outcome = await once(delivery, "buildbase", userId, async () => {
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
  if (outcome !== null) record(delivery, notification, "buildbase", userId, outcome);
}

async function toSlack(delivery: Delivery, notification: Notification): Promise<void> {
  const { event, deps } = delivery;
  const notice = notification.slack;
  if (notice === null || event.workspaceId === null || !SLACK_KINDS.includes(notification.kind))
    return;
  const workspaceId = event.workspaceId;
  const outcome = await once(delivery, "slack", "workspace", () =>
    deps.slack.post(workspaceId, notice),
  );
  if (outcome !== null) record(delivery, notification, "slack", null, outcome);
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
  await toSlack(delivery, notification);
}
