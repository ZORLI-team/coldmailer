/** What the task routes work with, from a request; tests set the clock. */
import type { Context } from "hono";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { createEventRuntime } from "../../../events/runtime.ts";
import { holdsPermission } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/viewer.ts";
import { WRITTEN_BY_HEADER, AGENT_WRITER } from "../../approval/written.ts";
import { readable, visibleMailboxes } from "../../inbox/visible.ts";
import type { TaskViewer } from "../context.ts";
import type { Rights } from "../improve/accept.ts";
import type { WorkContext } from "../replies/material.ts";

let clock: () => number = Date.now;

/** Replaces the clock of the task routes; answers the previous one. Tests only. */
export function setTasksClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export interface TaskRequest {
  readonly context: WorkContext;
  readonly viewer: TaskViewer;
  /** Whether a person's agent sent it. */
  readonly byAgent: boolean;
}

/** What the caller may do beside what the route asks for. */
export const rightsOf = (c: Context<AppEnv>): Rights => ({
  changeTypes: () => holdsPermission(c, OFFERS_UPDATE),
});

export async function requestOf(c: Context<AppEnv>): Promise<TaskRequest> {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const mailboxes = await visibleMailboxes(runtime.db, c.env.CACHE, viewer);
  return {
    context: {
      runtime,
      repository: runtime.db.forWorkspace(viewer.workspaceId),
      workspaceId: viewer.workspaceId,
      correlationId: c.get("correlationId"),
      logger: c.get("logger"),
      blobs: c.env.BLOBS,
    },
    viewer: { userId: viewer.userId, mailboxIds: readable(mailboxes).map(({ id }) => id) },
    byAgent: c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER,
  };
}
