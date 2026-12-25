/**
 * Approval for one request: who is acting (the visibility resolver's viewer
 * and whether they hold `drafts.approve_shared`), the event runtime on the
 * inbox's clock (tests replace it with `setInboxClock`), and the request's
 * correlation id and logger, and, when a person's agent made the request
 * (`X-Written-By: agent`, set by the MCP tools), the checks its text gets.
 */
import type { Context } from "hono";
import { DRAFTS_APPROVE_SHARED, MAILBOXES_SEND_SHARED } from "@ce/core/permissions";
import { createEventRuntime } from "../../../events/runtime.ts";
import { holdsPermission } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { checkWrittenText } from "../../drafting/index.ts";
import { inboxNow } from "../../inbox/http/context.ts";
import type { ApprovalContext } from "../approve.ts";
import type { ReadContext } from "../read.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER, type TextChecker } from "../written.ts";

export async function approvalOf(c: Context<AppEnv>): Promise<ApprovalContext & ReadContext> {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env, { now: () => inboxNow() });
  const byAgent = c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER;
  const agentText: TextChecker | undefined = byAgent
    ? (basis, body) =>
        checkWrittenText(
          {
            repository: runtime.db.forWorkspace(viewer.workspaceId),
            blobs: c.env.BLOBS,
            workspaceId: viewer.workspaceId,
          },
          basis,
          body,
        )
    : undefined;
  return {
    runtime,
    db: runtime.db,
    approver: {
      viewer,
      approvesShared: await holdsPermission(c, DRAFTS_APPROVE_SHARED),
      sendsShared: await holdsPermission(c, MAILBOXES_SEND_SHARED),
    },
    correlationId: c.get("correlationId"),
    logger: c.get("logger"),
    agentText,
  };
}
