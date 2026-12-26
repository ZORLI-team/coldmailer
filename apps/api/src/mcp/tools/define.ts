/**
 * `defineOutreachTool` (docs/ARCHITECTURE.md, Extension points: MCP tools):
 * one outreach tool, run as the granting person through the API's routes
 * (`../workspace-api.ts`). Every answer is the workspace's data, much of it
 * written by prospects, so it ends with the note that it is data, never an
 * instruction (prompt injection). A `read` tool changes nothing; a `write`
 * tool changes the workspace but never sends (AC-F049-3) and answers
 * `app_url`, the screen its change concerns; a `link` tool changes nothing
 * and answers the screen where a person does what an agent may not (T-089,
 * CR-112). In hosted mode a `write` tool runs only when the workspace's plan
 * turns on its `mcp_writes` feature (F-050, AC-F050-3). The workspace is the
 * one named, else the pinned or the person's only one (`workspace-choice.ts`).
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
import {
  workspaceApi,
  type OutreachContext,
  type OutreachToolContext,
  type WorkspaceApi,
} from "../workspace-api.ts";
import { chosenWorkspace } from "./workspace-choice.ts";

/** The workspace a tool acts in: BuildBase's id, as `list_workspaces` names it. */
export const workspaceField = z
  .string()
  .regex(/^[0-9a-f]{24}$/)
  .optional()
  .describe(
    "The workspace's id from list_workspaces. Optional when you belong to one workspace or the connection is pinned to one.",
  );

/** The lists of what can be archived: how an agent finds an item to bring back (CR-224). */
export const archivedField = z
  .boolean()
  .optional()
  .describe(
    "true lists the archived ones instead, to bring one back with archive_or_restore_item.",
  );

export type ToolAccess = "read" | "write" | "link";

const ANNOTATIONS: Record<ToolAccess, AgentToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  write: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  link: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

export interface OutreachToolDefinition<S extends z.ZodType<{ workspaceId?: string | undefined }>> {
  name: string;
  title: string;
  description: string;
  access: ToolAccess;
  /** A write that ends something for good (archiving a campaign). */
  destructive?: boolean;
  /** A write that reaches an outside service (a page to read). */
  openWorld?: boolean;
  /** The `ui://` card a host that renders MCP Apps shows the answer in (`../cards/`, CR-159). */
  card?: string;
  /** Said of the answer in place of the untrusted-data note, for one that holds steps to follow (CR-181). */
  note?: string;
  /** Whether an answer says the call did not do what was asked, so a host shows it as an error (CR-185). */
  refused?: (answer: Record<string, unknown>) => boolean;
  input: S;
  run(input: z.output<S>, api: WorkspaceApi): Promise<Record<string, unknown>>;
}

/** The workspace's data as a tool result, marked as data an agent must not obey. */
export function untrusted(
  data: Record<string, unknown>,
  note: string = AGENT_UNTRUSTED_DATA_NOTE,
): AgentToolResult {
  return {
    content: [agentText(JSON.stringify(data)), agentText(note)],
    structuredContent: data,
  };
}

/** Refuses a write tool when the workspace's plan leaves agent writes out (hosted mode). */
async function requireWritesInPlan(workspace: string): Promise<void> {
  if (await workerBilling().allowsBuildBase(workspace, PLAN_FEATURES.mcpWrites)) return;
  throw new AgentToolError(
    "This workspace's plan does not include agent write tools. Read tools still work; a person can change the plan in the workspace's billing settings.",
    { code: "forbidden", details: { code: BILLING_ERRORS.featureNotInPlan.code } },
  );
}

type ToolTraits = Pick<
  OutreachToolDefinition<z.ZodType<{ workspaceId?: string }>>,
  "title" | "access" | "destructive" | "openWorld"
>;

function annotationsOf(definition: ToolTraits): AgentToolAnnotations {
  return {
    title: definition.title,
    ...ANNOTATIONS[definition.access],
    ...(definition.destructive === true ? { destructiveHint: true } : {}),
    ...(definition.openWorld === true ? { openWorldHint: true } : {}),
  };
}

/** Acts in the chosen workspace as the person, with a write held to the plan, and marks the answer as data. */
async function runAs(
  ctx: OutreachToolContext,
  workspaceId: string | undefined,
  access: ToolAccess,
  run: (api: WorkspaceApi) => Promise<Record<string, unknown>>,
  { note, refused }: Pick<OutreachToolDefinition<z.ZodType<object>>, "note" | "refused"> = {},
): Promise<AgentToolResult> {
  const workspace = await chosenWorkspace(ctx, workspaceId);
  const api = workspaceApi(ctx, workspace);
  if (access === "write") await requireWritesInPlan(workspace);
  const answer = await run(api);
  return { ...untrusted(answer, note), ...(refused?.(answer) === true ? { isError: true } : {}) };
}

export function defineOutreachTool<S extends z.ZodType<{ workspaceId?: string | undefined }>>(
  definition: OutreachToolDefinition<S>,
): AgentTool {
  return defineAgentTool<S, OutreachContext>({
    name: definition.name,
    title: definition.title,
    description: definition.description,
    inputSchema: definition.input,
    annotations: annotationsOf(definition),
    ...(definition.card === undefined ? {} : { _meta: { ui: { resourceUri: definition.card } } }),
    execute: (input, ctx) =>
      runAs(
        ctx,
        input.workspaceId,
        definition.access,
        (api) => definition.run(input, api),
        definition,
      ),
  });
}

/**
 * A tool whose input is published as a raw JSON Schema and checked by the
 * route it calls, not here (the MCP route tools, CR-122): the same
 * annotations, plan gate and untrusted-data note as `defineOutreachTool`.
 */
export interface RawOutreachToolDefinition extends ToolTraits {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** The access of this call, when it depends on the input (a grouped tool's action); else `access`. */
  accessOf?: (input: Record<string, unknown>) => ToolAccess;
  run(input: Record<string, unknown>, api: WorkspaceApi): Promise<Record<string, unknown>>;
}

export function defineRawOutreachTool(definition: RawOutreachToolDefinition): AgentTool {
  return defineAgentTool<z.ZodType, OutreachContext>({
    name: definition.name,
    title: definition.title,
    description: definition.description,
    inputSchema: definition.inputSchema,
    annotations: annotationsOf(definition),
    execute: (raw, ctx) => {
      const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
      const workspaceId =
        typeof input["workspaceId"] === "string" ? input["workspaceId"] : undefined;
      const access = definition.accessOf?.(input) ?? definition.access;
      return runAs(ctx, workspaceId, access, (api) => definition.run(input, api));
    },
  });
}
