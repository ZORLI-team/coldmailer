/**
 * Approval for one request: who is acting (the visibility resolver's viewer
 * and whether they hold `drafts.approve_shared`), the event runtime on the
 * inbox's clock (tests replace it with `setInboxClock`), and the request's
 * correlation id and logger.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { requirePermission } from "../../../http/routes/auth/index.ts";
import type { Permission } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { inboxNow } from "../../inbox/http/context.ts";
import { DRAFTS_APPROVE_SHARED } from "../access.ts";
import type { ApprovalContext } from "../approve.ts";
import type { ReadContext } from "../read.ts";

async function holds(c: Context<AppEnv>, permission: Permission): Promise<boolean> {
  try {
    await requirePermission(c, permission);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.forbidden.code) return false;
    throw error;
  }
}

export async function approvalOf(c: Context<AppEnv>): Promise<ApprovalContext & ReadContext> {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env, { now: () => inboxNow() });
  return {
    runtime,
    db: runtime.db,
    approver: { viewer, approvesShared: await holds(c, DRAFTS_APPROVE_SHARED) },
    correlationId: c.get("correlationId"),
    logger: c.get("logger"),
  };
}
