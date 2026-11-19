/**
 * `defineOutreachTool` (docs/ARCHITECTURE.md, Extension points: MCP tools):
 * one outreach tool, run as the granting person through the API's routes
 * (`../workspace-api.ts`). Every answer is the workspace's data, much of it
 * written by prospects, so it ends with the note that it is data, never an
 * instruction (prompt injection). A `read` tool changes nothing; a `write`
 * tool changes a draft but never sends (AC-F049-3). In hosted mode a
 * `write` tool runs only when the workspace's plan turns on its
 * `mcp_writes` feature (F-050, AC-F050-3).
 */
import { z } from "zod";
import { BILLING_ERRORS, PLAN_FEATURES, workerBilling } from "../../platform/billing/index.ts";
import {
  AGENT_UNTRUSTED_DATA_NOTE,
  AgentToolError,
  agentText,
  defineAgentTool,
  type AgentTool,
  type AgentToolAnnotations,
  type AgentToolResult,
} from "../../platform/buildbase/index.ts";
import { workspaceApi, type OutreachContext, type WorkspaceApi } from "../workspace-api.ts";

/** The workspace a tool acts in: BuildBase's id, as `list_workspaces` names it. */
export const workspaceField = z
  .string()
  .regex(/^[0-9a-f]{24}$/)
  .optional()
  .describe(
    "The workspace's id from list_workspaces. Leave it out on a connection pinned to one workspace.",
  );

export type ToolAccess = "read" | "write";

const ANNOTATIONS: Record<ToolAccess, AgentToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  write: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};

export interface OutreachToolDefinition<S extends z.ZodType<{ workspaceId?: string | undefined }>> {
  name: string;
  title: string;
  description: string;
  access: ToolAccess;
  input: S;
  run(input: z.output<S>, api: WorkspaceApi): Promise<Record<string, unknown>>;
}

/** The workspace's data as a tool result, marked as data an agent must not obey. */
export function untrusted(data: Record<string, unknown>): AgentToolResult {
  return {
    content: [agentText(JSON.stringify(data)), agentText(AGENT_UNTRUSTED_DATA_NOTE)],
    structuredContent: data,
  };
}

/** Refuses a write tool when the workspace's plan leaves agent writes out (hosted mode). */
async function requireWritesInPlan(workspace: string | undefined): Promise<void> {
  if (workspace === undefined) return;
  if (await workerBilling().allowsBuildBase(workspace, PLAN_FEATURES.mcpWrites)) return;
  throw new AgentToolError(
    "This workspace's plan does not include agent write tools. Read tools still work; a person can change the plan in the workspace's billing settings.",
    { code: "forbidden", details: { code: BILLING_ERRORS.featureNotInPlan.code } },
  );
}

export function defineOutreachTool<S extends z.ZodType<{ workspaceId?: string | undefined }>>(
  definition: OutreachToolDefinition<S>,
): AgentTool {
  return defineAgentTool<S, OutreachContext>({
    name: definition.name,
    title: definition.title,
    description: definition.description,
    inputSchema: definition.input,
    annotations: { title: definition.title, ...ANNOTATIONS[definition.access] },
    execute: async (input, ctx) => {
      const api = workspaceApi(ctx, input.workspaceId);
      if (definition.access === "write")
        await requireWritesInPlan(input.workspaceId ?? ctx.workspaceId);
      return untrusted(await definition.run(input, api));
    },
  });
}
