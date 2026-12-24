/**
 * Which workspace a tool acts in (T-089, CR-112, the owner's request of
 * 2026-11-21): the `workspaceId` the agent gave (the routes still check the
 * person belongs to it); else the connection's pinned workspace; else the
 * person's only BuildBase workspace, read with their own session as the
 * built-in `list_workspaces` reads it. With two or more the agent is told to
 * choose, each named with its id; with none the person is told to create or
 * join one in the app first.
 */
import { AgentToolError, type AgentToolContext } from "../../platform/buildbase/index.ts";
import { requireSession, type OutreachToolContext } from "../workspace-api.ts";

export interface OutreachWorkspace {
  id: string;
  name: string;
}

/** The person's workspaces, as BuildBase lists them for their session. */
export async function workspacesOf(ctx: AgentToolContext): Promise<OutreachWorkspace[]> {
  try {
    const listed = await ctx.bb.workspace.list();
    return listed.map((workspace) => ({ id: workspace._id, name: workspace.name }));
  } catch (error) {
    if (error instanceof AgentToolError) throw error;
    throw new AgentToolError(
      "Could not read your workspaces just now; try again, or pass workspaceId from list_workspaces.",
      { code: "unavailable", retryable: true, details: { code: "dependency.unavailable" } },
    );
  }
}

/** BuildBase's id of the workspace a tool acts in; see the note above. */
export async function chosenWorkspace(
  ctx: OutreachToolContext,
  given: string | undefined,
): Promise<string> {
  if (given !== undefined) return given;
  if (ctx.workspaceId !== undefined) return ctx.workspaceId;
  requireSession(ctx);
  const workspaces = await workspacesOf(ctx);
  const [only] = workspaces;
  if (only !== undefined && workspaces.length === 1) return only.id;
  if (only === undefined)
    throw new AgentToolError(
      "You belong to no workspace yet. Open the app, sign in and create or join a workspace, then try again.",
      { code: "not_found", details: { code: "auth.no_workspace" } },
    );
  const named = workspaces.map((workspace) => `${workspace.name} (${workspace.id})`).join(", ");
  throw new AgentToolError(
    `You belong to ${workspaces.length} workspaces: ${named}. Pass the one to act in as workspaceId.`,
    { code: "bad_request", details: { code: "auth.workspace_required", workspaces } },
  );
}
