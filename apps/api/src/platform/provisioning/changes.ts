/**
 * The changes a verified BuildBase delivery makes (F-012). Each commits in
 * one batch with the delivery's mark in `processed_events` (instance-wide,
 * handler `webhooks.buildbase`) and the event it causes, so a delivery is
 * acted on once however often BuildBase sends it (CL-EVENT-03).
 *
 * - provision: the directory entry, the workspace record, an audit entry and
 *   `workspace.provisioned`. The directory's unique section makes a second
 *   provisioning of the same workspace fail, so it happens exactly once.
 * - archive: the workspace record becomes archived (replacing the version
 *   read, as settings do), an audit entry and `workspace.archived`.
 * - member: `member.role_changed` (version 2) for an active workspace.
 *
 * A delivery we do not act on (another event, or a workspace we never
 * provisioned) changes nothing and is not marked.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createEvent, EVENT_CATALOG, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, auditLog, eq, processedEvents, settings, type UnitOfWork } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { DeliveryAction } from "./delivery.ts";
import { activeWorkspaceId } from "./directory.ts";
import {
  BUILDBASE_ACTOR,
  directoryEntry,
  directorySection,
  storedWorkspace,
  WORKSPACE_SECTION,
  type WorkspaceRecord,
} from "./records.ts";

/** The `processed_events` handler name that marks a BuildBase delivery as handled. */
export const WEBHOOK_HANDLER = "webhooks.buildbase";

export type ChangeOutcome =
  "provisioned" | "archived" | "member_changed" | "unchanged" | "ignored" | "duplicate";

export interface ChangeContext {
  runtime: EventRuntime;
  logger: Logger;
  correlationId: Id<"cor">;
  /** The delivery's id (or, for an old body without one, its signature). */
  deliveryKey: string;
}

const MEMBER_ROLE_CHANGED_V2 = getEvent("member.role_changed", 2);

function isConflict(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.conflict.code;
}

function markQuery(context: ChangeContext) {
  return context.runtime.db
    .forInstance()
    .insert(processedEvents, { eventId: context.deliveryKey, handler: WEBHOOK_HANDLER });
}

/** True when this delivery was handled before. */
export async function alreadyDelivered(context: ChangeContext): Promise<boolean> {
  const [row] = await context.runtime.db.forInstance().select(processedEvents, {
    where: and(
      eq(processedEvents.eventId, context.deliveryKey),
      eq(processedEvents.handler, WEBHOOK_HANDLER),
    ),
    limit: 1,
  });
  return row !== undefined;
}

/** Commits the batch with the delivery's mark; a lost race with the same change is a duplicate. */
async function commit(
  context: ChangeContext,
  uow: UnitOfWork,
  events: readonly EventInput[],
  outcome: ChangeOutcome,
): Promise<ChangeOutcome> {
  uow.add(markQuery(context));
  try {
    await commitAndDispatch(context.runtime, uow, events, context.logger);
    return outcome;
  } catch (error) {
    if (isConflict(error)) return "duplicate";
    throw error;
  }
}

/** Records the delivery as handled with no other change. */
function settle(context: ChangeContext, outcome: ChangeOutcome): Promise<ChangeOutcome> {
  return commit(context, context.runtime.db.forInstance().unitOfWork(), [], outcome);
}

function eventInput(context: ChangeContext, workspaceId: Id<"ws">, subject: string) {
  return {
    workspaceId,
    correlationId: context.correlationId,
    causationId: null,
    subject,
    actor: BUILDBASE_ACTOR,
  };
}

function audit(
  context: ChangeContext,
  workspaceId: Id<"ws">,
  action: string,
  before: WorkspaceRecord | null,
  after: WorkspaceRecord,
) {
  return context.runtime.db.forWorkspace(workspaceId).insert(auditLog, {
    actor: BUILDBASE_ACTOR,
    action,
    subject: `workspace:${workspaceId}`,
    before,
    after,
    correlationId: context.correlationId,
  });
}

async function provision(context: ChangeContext, buildBaseWorkspaceId: string) {
  const { runtime } = context;
  if ((await directoryEntry(runtime.db, buildBaseWorkspaceId)) !== null)
    return settle(context, "unchanged");
  const workspaceId = runtime.newId("ws");
  const workspace = runtime.db.forWorkspace(workspaceId);
  const record: WorkspaceRecord = {
    buildBaseWorkspaceId,
    status: "active",
    provisionedAt: runtime.now(),
    archivedAt: null,
  };
  const uow = workspace.unitOfWork();
  uow.add(
    runtime.db.forInstance().insert(settings, {
      section: directorySection(buildBaseWorkspaceId),
      value: { workspaceId },
      updatedBy: BUILDBASE_ACTOR,
    }),
  );
  uow.add(
    workspace.insert(settings, {
      section: WORKSPACE_SECTION,
      value: record,
      updatedBy: BUILDBASE_ACTOR,
    }),
  );
  uow.add(audit(context, workspaceId, "workspace.provisioned", null, record));
  const event = createEvent(
    EVENT_CATALOG.workspaceProvisioned,
    { ...eventInput(context, workspaceId, workspaceId), payload: { workspaceId } },
    { newId: runtime.newId, now: runtime.now },
  );
  return commit(context, uow, [event], "provisioned");
}

async function archive(context: ChangeContext, buildBaseWorkspaceId: string) {
  const { runtime } = context;
  const stored = await storedWorkspace(runtime.db, buildBaseWorkspaceId);
  if (stored === null) return "ignored";
  if (stored.record.status === "archived") return settle(context, "unchanged");
  const { workspaceId, version } = stored;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const record: WorkspaceRecord = {
    ...stored.record,
    status: "archived",
    archivedAt: runtime.now(),
  };
  const uow = workspace.unitOfWork();
  // Replacing the version read makes a concurrent change fail on the unique section index.
  uow.add(
    workspace.delete(
      settings,
      and(eq(settings.section, WORKSPACE_SECTION), eq(settings.version, version)),
    ),
  );
  uow.add(
    workspace.insert(settings, {
      section: WORKSPACE_SECTION,
      version: version + 1,
      value: record,
      updatedBy: BUILDBASE_ACTOR,
    }),
  );
  uow.add(audit(context, workspaceId, "workspace.archived", stored.record, record));
  const event = createEvent(
    EVENT_CATALOG.workspaceArchived,
    { ...eventInput(context, workspaceId, workspaceId), payload: { workspaceId } },
    { newId: runtime.newId, now: runtime.now },
  );
  return commit(context, uow, [event], "archived");
}

type MemberAction = Extract<DeliveryAction, { kind: "member" }>;

async function member(context: ChangeContext, action: MemberAction) {
  const { runtime } = context;
  const workspaceId = await activeWorkspaceId(runtime.db, action.buildBaseWorkspaceId);
  if (workspaceId === null) return "ignored";
  if (action.change === "role_changed" && action.role === action.previousRole)
    return settle(context, "unchanged");
  const { userId, change, role, previousRole } = action;
  const event = createEvent(
    MEMBER_ROLE_CHANGED_V2,
    {
      ...eventInput(context, workspaceId, `member:${userId}`),
      payload: { userId, change, role, previousRole },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  return commit(
    context,
    runtime.db.forWorkspace(workspaceId).unitOfWork(),
    [event],
    "member_changed",
  );
}

/** Applies a delivery's action, marking the delivery handled in the same batch. */
export function applyAction(
  context: ChangeContext,
  action: DeliveryAction,
): Promise<ChangeOutcome> {
  switch (action.kind) {
    case "provision":
      return provision(context, action.buildBaseWorkspaceId);
    case "archive":
      return archive(context, action.buildBaseWorkspaceId);
    case "member":
      return member(context, action);
    case "ignored":
      return Promise.resolve("ignored");
  }
}
