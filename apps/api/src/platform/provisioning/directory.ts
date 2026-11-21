/**
 * The workspace directory the sign-in guards ask (T-014's
 * `setWorkspaceDirectory`): our `ws_` id for a BuildBase workspace, only
 * while it is provisioned and not archived. An archived workspace answers
 * null, so no request can act in it any more (AC-F012-2). Read from D1 on
 * every request (two indexed lookups), so archiving takes effect at once.
 *
 * Background work (mailboxes, sequences, research) asks
 * `isWorkspaceActive` before acting for a workspace.
 */
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import type { WorkerBindings } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import type { WorkspaceDirectory } from "../buildbase/workspaces.ts";
import { storedWorkspace, workspaceRecord } from "./records.ts";

export async function activeWorkspaceId(
  db: Database,
  buildBaseWorkspaceId: string,
): Promise<Id<"ws"> | null> {
  const stored = await storedWorkspace(db, buildBaseWorkspaceId);
  return stored?.record.status === "active" ? stored.workspaceId : null;
}

/** True while the workspace is provisioned and not archived. */
export async function isWorkspaceActive(db: Database, workspaceId: Id<"ws">): Promise<boolean> {
  return (await workspaceRecord(db, workspaceId))?.record.status === "active";
}

/** The D1-backed directory that `src/http/routes/index.ts` installs. */
export const provisionedWorkspaces: WorkspaceDirectory = (env: WorkerBindings, id: string) =>
  activeWorkspaceId(createEventRuntime(env).db, id);
