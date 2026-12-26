/**
 * Grouped MCP route tools (CR-125): routes whose decisions name the same
 * group share one tool, so the API's tools stay within MCP_TOOLS_MAX. The
 * agent picks the route with `action`; the other fields are the union of the
 * routes' own (path parameters and query by name, the bodies as one of
 * them), and the route chosen checks its input itself, as its own tool
 * would. Each action keeps its decision: its screen, `needsPerson` and notes,
 * and its access, so a read action is not held to the plan's agent writes.
 */
import { z } from "zod";
import { AgentToolError, type AgentTool } from "../../platform/buildbase/index.ts";
import { defineRawOutreachTool, workspaceField } from "./define.ts";
import { callRoute, CREDITS_NOTE, jsonSchemaOf, WRITE_NOTE, type RouteCall } from "./route-call.ts";

function actionOf(call: RouteCall): string {
  return call.decision.group?.action ?? "";
}

/** One field several actions take: as it is when they agree, else any of their kinds (an `ofr_` or a `prs_` id). */
function eitherOf(fields: readonly z.ZodType[]): z.ZodType {
  const kinds = new Map(fields.map((field) => [JSON.stringify(jsonSchemaOf({ field })), field]));
  const [first, second, ...rest] = [...kinds.values()];
  if (first === undefined) throw new Error("a grouped field needs a schema");
  return second === undefined ? first : z.union([first, second, ...rest]);
}

interface Needing {
  readonly properties?: Readonly<Record<string, Needing>>;
  readonly required?: readonly string[];
}

/** " (needs taskId and body with version)": the fields an action cannot go without. */
function needsOf({ input }: RouteCall): string {
  const { properties = {}, required = [] } = input.schema as Needing;
  const inBody = properties["body"]?.required ?? [];
  const named = required.map((name) =>
    name === "body" && inBody.length > 0 ? `body with ${inBody.join(", ")}` : name,
  );
  return named.length === 0 ? "" : ` (needs ${named.join(" and ")})`;
}

/** The routes' fields as one input: by name, and the bodies as one of them. */
function groupShape(calls: readonly RouteCall[]): Record<string, z.ZodType> {
  const actions = calls.map(actionOf) as [string, ...string[]];
  const shape: Record<string, z.ZodType> = {
    workspaceId: workspaceField,
    action: z.enum(actions).describe("Which of the tool's actions to take."),
  };
  const bodies: z.ZodType[] = [];
  const named = new Map<string, z.ZodType[]>();
  for (const call of calls)
    for (const [name, field] of Object.entries(call.input.fields)) {
      if (name === "body") bodies.push(field);
      else named.set(name, [...(named.get(name) ?? []), field]);
    }
  for (const [name, fields] of named) shape[name] = eitherOf(fields).optional();
  const [first, second, ...rest] = bodies;
  if (first !== undefined)
    shape["body"] = (second === undefined ? first : z.union([first, second, ...rest]))
      .optional()
      .describe("The chosen action's body, as its route takes it.");
  return shape;
}

/** One tool for `calls`, all of one group, each as an action. */
export function groupedToolOf(calls: readonly RouteCall[]): AgentTool {
  const group = calls[0]?.decision.group;
  if (group === undefined) throw new Error("a grouped tool needs a group");
  const byAction = new Map(calls.map((call) => [actionOf(call), call]));
  if (byAction.size !== calls.length) throw new Error(`${group.name}: an action is used twice`);
  const decisions = calls.map((call) => call.decision);
  const writes = decisions.some((decision) => decision.access === "write");
  const notes = [
    `${group.title}.`,
    ...calls.map((call) => `${actionOf(call)}: ${call.summary}${needsOf(call)}.`),
    writes ? WRITE_NOTE : "",
    decisions.some((decision) => decision.credits === true) ? CREDITS_NOTE : "",
  ];
  return defineRawOutreachTool({
    name: group.name,
    title: group.title,
    description: notes.filter((note) => note !== "").join(" "),
    access: writes ? "write" : "read",
    ...(decisions.some((decision) => decision.destructive === true) ? { destructive: true } : {}),
    ...(decisions.some((decision) => decision.openWorld === true) ? { openWorld: true } : {}),
    inputSchema: jsonSchemaOf(groupShape(calls)),
    accessOf: (args) =>
      byAction.get(String(args["action"]))?.decision.access === "read" ? "read" : "write",
    run: (args, api) => {
      const call = byAction.get(String(args["action"]));
      if (call === undefined)
        throw new AgentToolError(`Give action: one of ${[...byAction.keys()].join(", ")}.`, {
          code: "bad_request",
          details: { code: "mcp.field_required", field: "action" },
        });
      return callRoute(call, args, api);
    },
  });
}
