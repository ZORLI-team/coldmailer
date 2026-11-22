/**
 * Reaching a workspace's live updates: one WorkspaceLive Durable Object per
 * workspace, named by the workspace id (docs/ARCHITECTURE.md). The binding
 * is `WORKSPACE_LIVE` in apps/api/wrangler.jsonc.
 */
import type { Id } from "@ce/core/ids";
import { z } from "zod";
import type { WorkspaceLive } from "./index.ts";

export interface LiveBindings {
  WORKSPACE_LIVE: DurableObjectNamespace<WorkspaceLive>;
}

export function liveFor(
  namespace: DurableObjectNamespace<WorkspaceLive>,
  workspaceId: Id<"ws">,
): DurableObjectStub<WorkspaceLive> {
  return namespace.get(namespace.idFromName(workspaceId));
}

/** Who a socket belongs to and which mailboxes' threads it may hear about, until `until`. */
export const liveViewerSchema = z.strictObject({
  userId: z.string().min(1),
  mailboxIds: z.array(z.string()),
  until: z.number().int(),
});
export type LiveViewer = z.infer<typeof liveViewerSchema>;

/** The header the API Worker hands the viewer to the object in, on the upgrade it forwards. */
export const LIVE_VIEWER_HEADER = "X-Live-Viewer";

/** A change to one thread: ids only; the app reads the thread again through the API. */
export const liveChangeSchema = z.strictObject({
  threadId: z.string(),
  mailboxId: z.string(),
});
export type LiveChange = z.infer<typeof liveChangeSchema>;

/** The close code that asks the app to fetch a new ticket and connect again. */
export const LIVE_RENEW_CLOSE_CODE = 4001;
