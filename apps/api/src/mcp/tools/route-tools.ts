/**
 * MCP route tools (CR-122): a tool for every route whose agent decision is
 * `read` or `write` (`decisions.ts`), built from the route's own schemas:
 * its path parameters and query as top-level fields, its JSON body as
 * `body`, named from the operationId and described from its summary. The
 * input is published as JSON Schema and checked by the route itself, which
 * the tool calls in-process as the person (`../workspace-api.ts`), so the
 * route's guards, approval rules and audit are the app's. Routes whose
 * decision is `link` share one tool, `get_app_link`, that answers the app
 * screen where a person does it. A route a hand-written tool covers gets
 * none, and a route without a decision gets none (a test fails first).
 */
import type { RouteConfig } from "@hono/zod-openapi";
import { z } from "zod";
import { registeredRoutes, type RegisteredRoute } from "../../http/registry.ts";
import type { Api } from "../../http/types.ts";
import { AgentToolError, type AgentTool } from "../../platform/buildbase/index.ts";
import type { SearchParams, WorkspaceApi } from "../workspace-api.ts";
import type { LinkDecision, RouteToolDecision } from "./decision-kinds.ts";
import { AGENT_DECISIONS } from "./decisions.ts";
import { defineOutreachTool, defineRawOutreachTool, workspaceField } from "./define.ts";
import { linked } from "./links.ts";

/** The tool name an operationId takes: `listOffers` → `list_offers`. */
export function snakeCase(operationId: string): string {
  return operationId.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

/** A route's operationId and summary, or null for a route without one. */
function describedOf(route: RegisteredRoute): { id: string; summary: string } | null {
  const id = route.config?.operationId;
  if (id === undefined) return null;
  return { id, summary: route.config?.summary ?? id };
}

function shapeOf(schema: unknown, where: string): Record<string, z.ZodType> {
  if (schema === undefined) return {};
  if (schema instanceof z.ZodObject) return schema.shape;
  throw new Error(`${where}: the route tool needs an object schema`);
}

function bodyOf(config: RouteConfig): { schema: z.ZodType; required: boolean } | null {
  const body = config.request?.body;
  const media = body?.content["application/json"];
  const schema: unknown = media !== undefined && "schema" in media ? media.schema : undefined;
  if (!(schema instanceof z.ZodType)) return null;
  return { schema, required: body?.required === true };
}

interface RouteInput {
  params: string[];
  query: string[];
  hasBody: boolean;
  schema: Record<string, unknown>;
}

/** The route's request as one tool input, published as JSON Schema. */
export function routeInputOf(id: string, config: RouteConfig): RouteInput {
  const params = shapeOf(config.request?.params, `${id} params`);
  const query = shapeOf(config.request?.query, `${id} query`);
  const body = bodyOf(config);
  const shape: Record<string, z.ZodType> = { workspaceId: workspaceField };
  for (const [name, field] of [...Object.entries(params), ...Object.entries(query)]) {
    if (name in shape || name === "body") throw new Error(`${id}: field ${name} is used twice`);
    shape[name] = field;
  }
  if (body !== null) shape["body"] = body.required ? body.schema : body.schema.optional();
  const schema = z.toJSONSchema(z.object(shape), {
    io: "input",
    target: "draft-2020-12",
    unrepresentable: "any",
  }) as Record<string, unknown>;
  return {
    params: Object.keys(params),
    query: Object.keys(query),
    hasBody: body !== null,
    schema,
  };
}

type Primitive = string | number | boolean;

function queryValue(value: unknown): Primitive | Primitive[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) return value.map((item) => queryValue(item)).flat() as Primitive[];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  return JSON.stringify(value);
}

function filled(template: string, input: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = input[name];
    if (typeof value !== "string" && typeof value !== "number")
      throw new AgentToolError(`Give ${name}.`, {
        code: "bad_request",
        details: { code: "mcp.field_required", field: name },
      });
    return encodeURIComponent(String(value));
  });
}

const WRITE_NOTE = "Changes the workspace as you, as the app would; sends no email.";
const CREDITS_NOTE = "Costs credits in hosted mode.";

function routeTool(route: RegisteredRoute, config: RouteConfig, decision: RouteToolDecision) {
  const { id, summary } = describedOf(route) ?? { id: "", summary: "" };
  const input = routeInputOf(id, config);
  const notes = [
    `${summary}.`,
    config.description ?? "",
    decision.access === "write" ? WRITE_NOTE : "",
    decision.credits === true ? CREDITS_NOTE : "",
  ];
  return defineRawOutreachTool({
    name: decision.name ?? snakeCase(id),
    title: summary,
    description: notes.filter((note) => note !== "").join(" "),
    access: decision.access,
    ...(decision.destructive === true ? { destructive: true } : {}),
    ...(decision.openWorld === true ? { openWorld: true } : {}),
    inputSchema: input.schema,
    run: async (args: Record<string, unknown>, api: WorkspaceApi) => {
      const query: SearchParams = {};
      for (const name of input.query) query[name] = queryValue(args[name]);
      const body = input.hasBody ? args["body"] : undefined;
      const answer = await api.request(route.method, filled(route.path, args), query, body);
      if (decision.screen === undefined) return answer;
      return linked(answer, api.appUrl(filled(decision.screen, args)));
    },
  });
}

interface LinkAction {
  action: string;
  summary: string;
  decision: LinkDecision;
}

function appLinkTool(actions: readonly LinkAction[]): AgentTool {
  const names = actions.map((entry) => entry.action);
  const byName = new Map(actions.map((entry) => [entry.action, entry]));
  return defineOutreachTool({
    name: "get_app_link",
    title: "Link to an app screen for what stays a person's",
    description: `Answers the app screen where a person does what an agent may not: it takes a password, secret or key, starts or restarts email, or changes who may see or contact what. Actions: ${names.join(", ")}. Link only; changes nothing.`,
    access: "link",
    input: z.object({
      workspaceId: workspaceField,
      action: z.enum(names as [string, ...string[]]).describe("What the person is to do."),
    }),
    run: ({ action }, api) => {
      const entry = byName.get(action);
      const why = entry?.decision.why ?? "";
      return Promise.resolve(
        linked(
          {
            action,
            needsPerson: `${entry?.summary ?? action}: a person does this in the app, as ${why}.`,
          },
          api.appUrl(entry?.decision.screen ?? "/"),
        ),
      );
    },
  });
}

/** The route tools and `get_app_link`, from `routes` and their decisions. */
export function routeToolsOf(routes: readonly RegisteredRoute[]): AgentTool[] {
  const tools: AgentTool[] = [];
  const links: LinkAction[] = [];
  for (const route of routes) {
    const described = describedOf(route);
    const decision = described === null ? undefined : AGENT_DECISIONS[described.id];
    if (described === null || decision === undefined || route.config === null) continue;
    if (decision.tool !== undefined) continue;
    if (decision.access === "link")
      links.push({ action: snakeCase(described.id), summary: described.summary, decision });
    else if (decision.access !== "never") tools.push(routeTool(route, route.config, decision));
  }
  if (links.length > 0) tools.push(appLinkTool(links));
  return tools;
}

const built = new WeakMap<Api, AgentTool[]>();

/** The route tools of `api`'s registered routes, built once per app. */
export function routeTools(api: Api): readonly AgentTool[] {
  const known = built.get(api);
  if (known !== undefined) return known;
  const tools = routeToolsOf(registeredRoutes(api));
  built.set(api, tools);
  return tools;
}
