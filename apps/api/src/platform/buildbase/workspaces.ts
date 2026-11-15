/**
 * Which workspace a request acts in. The app sends the BuildBase workspace id
 * it has open in the `X-Workspace-Id` header; BuildBase says what the person
 * may do there, and the workspace directory maps it to our `ws_` id.
 *
 * Workspaces are provisioned from BuildBase's webhooks by T-015, which
 * installs the directory with `setWorkspaceDirectory`. Until then no
 * workspace is provisioned, so no request can act in one.
 */
import type { Id } from "@ce/core/ids";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";

export const WORKSPACE_HEADER = "X-Workspace-Id";

/** BuildBase ids are 24 hex characters. */
export const buildBaseWorkspaceIdSchema = z.string().regex(/^[0-9a-f]{24}$/);

/** Our id for a BuildBase workspace, or null when it is not provisioned (yet, or any more). */
export type WorkspaceDirectory = (
  env: WorkerBindings,
  buildBaseWorkspaceId: string,
) => Promise<Id<"ws"> | null>;

export const noWorkspacesProvisioned: WorkspaceDirectory = () => Promise.resolve(null);

let directory: WorkspaceDirectory = noWorkspacesProvisioned;

/** Replaces the workspace directory; answers the previous one. Used by T-015 and tests. */
export function setWorkspaceDirectory(next: WorkspaceDirectory): WorkspaceDirectory {
  const previous = directory;
  directory = next;
  return previous;
}

export function localWorkspaceId(
  env: WorkerBindings,
  buildBaseWorkspaceId: string,
): Promise<Id<"ws"> | null> {
  return directory(env, buildBaseWorkspaceId);
}
