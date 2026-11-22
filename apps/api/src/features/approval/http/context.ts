/**
 * Approval for one request: who is acting (the visibility resolver's viewer
 * and whether they hold `drafts.approve_shared`), the event runtime on the
 * inbox's clock (tests replace it with `setInboxClock`), and the request's
 * correlation id and logger.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { holdsPermission } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { inboxNow } from "../../inbox/http/context.ts";
import { DRAFTS_APPROVE_SHARED } from "../access.ts";
import type { ApprovalContext } from "../approve.ts";
import type { ReadContext } from "../read.ts";

export async function approvalOf(c: Context<AppEnv>): Promise<ApprovalContext & ReadContext> {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env, { now: () => inboxNow() });
  return {
    runtime,
    db: runtime.db,
    approver: { viewer, approvesShared: await holdsPermission(c, DRAFTS_APPROVE_SHARED) },
    correlationId: c.get("correlationId"),
    logger: c.get("logger"),
  };
}
