/** The events of first emails approved in groups (CR-185). */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { ReviewEventContext } from "../events.ts";
import type { GroupRow, GroupStatus } from "./store.ts";

export type GroupAction = "approve" | "undo";

const eventOf = (
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  type: string,
  groupId: string,
  payload: Record<string, unknown>,
): EventInput =>
  createEvent(
    getEvent(type, 1),
    {
      workspaceId,
      subject: `email_group:${groupId}`,
      actor: context.actor,
      correlationId: context.correlationId,
      causationId: null,
      payload: { groupId, ...payload },
    },
    { newId: context.newId, now: context.now },
  );

export const groupChanged = (
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  group: Pick<GroupRow, "id" | "campaignId">,
  status: GroupStatus,
): EventInput =>
  eventOf(context, workspaceId, "email_group.changed", group.id, {
    campaignId: group.campaignId,
    status,
  });

export const batchQueued = (
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  groupId: string,
  action: GroupAction,
  baseUrl: string,
): EventInput =>
  eventOf(context, workspaceId, "email_group.batch_queued", groupId, { action, baseUrl });
