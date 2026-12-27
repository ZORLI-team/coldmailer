/**
 * `member.role_changed` (CR-241): emails are approved automatically as the
 * person who saved the checklist, so it is turned off when they leave or
 * their role changes, as the API keys they made stop. Someone who may still
 * change settings turns it on again as themselves.
 */
import { getEvent, type EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, auditLog, autoApprovalRules, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { workerDeps, type SequenceDeps } from "../../sequences/deps.ts";
import { rulesOf } from "./rules.ts";

export const AUTO_APPROVAL_HANDLER = "review.auto_approval_ended";

const { version } = getEvent("member.role_changed", 2);
const fields = z.object({
  userId: z.string().min(1),
  change: z.enum(["joined", "left", "role_changed"]),
});

export function autoApprovalEnder(deps: Pick<SequenceDeps, "runtime"> = workerDeps): EventHandler {
  return Object.freeze({
    name: AUTO_APPROVAL_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      if (event.version !== version || event.workspaceId === null) return;
      const source = { source: "member.role_changed payload" };
      const { userId, change } = parseWith(fields, event.payload, source);
      if (change === "joined") return;
      const workspaceId = parseWith(idSchema("ws"), event.workspaceId, source);
      const { db }: EventRuntime = await deps.runtime();
      const rules = await rulesOf(db, workspaceId);
      if (rules?.enabled !== true || rules.changedBy !== userId) return;
      // In a batch of its own: this database is not the context's. Again, it changes nothing.
      await db.batch([
        db.forInstance().update(
          autoApprovalRules,
          {
            enabled: false,
            stopReason: "member_changed",
            version: rules.version + 1,
            dueAt: null,
          },
          and(
            eq(autoApprovalRules.rulesWorkspaceId, workspaceId),
            eq(autoApprovalRules.version, rules.version),
          ),
        ),
        db.forWorkspace(workspaceId).insert(auditLog, {
          actor: "system",
          action: "auto_approval.changed",
          subject: `workspace:${workspaceId}`,
          before: { enabled: true },
          after: { enabled: false, reason: "member_changed", member: userId },
          correlationId: event.correlationId,
        }),
      ]);
      context.logger.info("automatic approval turned off", { reason: "member_changed" });
    },
  } satisfies EventHandler);
}
