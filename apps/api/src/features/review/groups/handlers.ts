/**
 * `email_group.batch_queued` (CR-185): approves the next emails of a group,
 * or takes their approval back, EMAIL_GROUP_BATCH_SIZE at a time. Each
 * email goes through the approval every other one does, checks included; one
 * that cannot be approved leaves the group and waits in Review, and a campaign
 * that takes none stops it (CR-222). Every step
 * reads what is left, so a redelivery goes on where the last one stopped.
 */
import { EMAIL_GROUP_BATCH_SIZE } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, emailGroups, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { workerDeps, type SequenceDeps } from "../../sequences/deps.ts";
import type { GroupStatus } from "./store.ts";

export const EMAIL_GROUP_HANDLER = "review.email_group_batch";

const schema = z.object({
  groupId: idSchema("egr"),
  action: z.enum(["approve", "undo"]),
  baseUrl: z.string(),
});

interface Batch {
  readonly deps: SequenceDeps;
  readonly runtime: EventRuntime;
  readonly event: EventEnvelope;
  readonly context: HandlerContext;
  readonly workspaceId: Id<"ws">;
  readonly baseUrl: string;
}

type Groups = typeof import("./work.ts");

/** Approves the next emails; answers whether some are left, or that the campaign takes none. */
async function approveNext(
  batch: Batch,
  groups: Groups,
  groupId: string,
): Promise<boolean | "stopped"> {
  const { deps, runtime, event, context, workspaceId, baseUrl } = batch;
  const { logger } = context;
  const work = await groups.toApprove(runtime.db.forWorkspace(workspaceId), groupId);
  if (work === null) return false;
  const approving = await groups.approvingFor({
    runtime,
    logger,
    runs: await deps.runs(logger),
    baseUrl,
    correlationId: event.correlationId,
    userId: work.group.decidedBy ?? work.group.startedBy,
    workspaceId,
  });
  for (const email of work.emails.slice(0, EMAIL_GROUP_BATCH_SIZE)) {
    try {
      await approving(work.group, email);
    } catch (error) {
      // Refused: it left the group and says why. Anything else is tried again.
      if (!isAppError(error) || error.kind !== "permanent") throw error;
      logger.info("email not approved with its group", { groupId, code: error.code });
      if (groups.isAboutCampaign(error.code)) return "stopped";
    }
  }
  return work.emails.length > EMAIL_GROUP_BATCH_SIZE;
}

/** Takes the next approvals back; answers whether some are left. */
async function undoNext(batch: Batch, groups: Groups, groupId: string): Promise<boolean> {
  const { deps, runtime, event, context, workspaceId } = batch;
  const { logger } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const approvals = await groups.toUndo(workspace, groupId);
  if (approvals === null) return false;
  const cause = {
    correlationId: event.correlationId,
    causationId: event.id,
    actor: event.actor,
  };
  const runs = await deps.runs(logger);
  for (const approval of approvals.slice(0, EMAIL_GROUP_BATCH_SIZE)) {
    const stopped = await groups.takeBack({ runtime, logger, cause }, workspace, approval);
    if (stopped !== null) await runs.wake(stopped.id as Id<"enr">);
  }
  return approvals.length > EMAIL_GROUP_BATCH_SIZE;
}

const ENDS: Readonly<Record<"approve" | "undo", { from: GroupStatus; to: GroupStatus }>> = {
  approve: { from: "approving", to: "approved" },
  undo: { from: "undoing", to: "undone" },
};

export function emailGroupWorker(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: EMAIL_GROUP_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(schema, event.payload, { source: `${event.type} payload` });
      const { groupId, action, baseUrl } = payload;
      const workspaceId = parseWith(idSchema("ws"), event.workspaceId, {
        source: "event workspace",
      });
      // Loaded on first use: approving reaches the handlers' own registry.
      const groups = await import("./work.ts");
      const { from, to } = ENDS[action];
      const group = await groups.groupById(context.repository, groupId);
      if (group?.status !== from) return;
      const runtime = await deps.runtime();
      const batch = { deps, runtime, event, context, workspaceId, baseUrl };
      const more = await (action === "approve" ? approveNext : undoNext)(batch, groups, groupId);
      const subject = `email_group:${groupId}`;
      if (more === true) {
        context.emit(context.followUp("email_group.batch_queued", { subject, payload }));
        return;
      }
      const ended =
        more === "stopped"
          ? ({ status: "stopped", stopReason: "campaign" } as const)
          : ({ status: to } as const);
      context.add(
        context.repository.update(
          emailGroups,
          ended,
          // A person may have stopped it meanwhile.
          and(eq(emailGroups.id, groupId), eq(emailGroups.status, from)),
        ),
      );
      context.emit(
        context.followUp("email_group.changed", {
          subject,
          payload: { groupId, campaignId: group.campaignId, status: ended.status },
        }),
      );
    },
  } satisfies EventHandler);
}
