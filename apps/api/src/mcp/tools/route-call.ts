/**
 * How a generated MCP route tool calls its route (CR-122, CR-125): the
 * route's request as one tool input (path parameters and query as fields,
 * the JSON body as `body`), and the call itself, in-process as the person,
 * answering app_url for a write. A value the decision names as a person's
 * (`needsPerson`) is not sent: the answer is the screen where they do it.
 */
import type { RouteConfig } from "@hono/zod-openapi";
import { z } from "zod";
import type { RegisteredRoute } from "../../http/registry.ts";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import type { SearchParams, WorkspaceApi } from "../workspace-api.ts";
import type { RouteToolDecision, ToolArgs } from "./decision-kinds.ts";
import { workspaceField } from "./define.ts";
import { describeFields, PUBLISHED_AS } from "./field-descriptions.ts";
import { linked } from "./links.ts";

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

export interface RouteInput {
  params: string[];
  query: string[];
  hasBody: boolean;
  /** The route's own fields (path parameters, query, `body`), without `workspaceId`. */
  fields: Record<string, z.ZodType>;
  schema: Record<string, unknown>;
}

/** The input's JSON Schema, as tools publish it. */
export function jsonSchemaOf(shape: Record<string, z.ZodType>): Record<string, unknown> {
  const input = z.object(shape);
  describeFields(input);
  return z.toJSONSchema(input, PUBLISHED_AS);
}

/** The route's request as one tool input, published as JSON Schema. */
export function routeInputOf(id: string, config: RouteConfig): RouteInput {
  const params = shapeOf(config.request?.params, `${id} params`);
  // A field another one replaced stays for the callers that send it; an agent learns only the new one.
  const query = Object.entries(shapeOf(config.request?.query, `${id} query`)).filter(
    ([, field]) => field.meta()?.deprecated !== true,
  );
  const body = bodyOf(config);
  const fields: Record<string, z.ZodType> = {};
  for (const [name, field] of [...Object.entries(params), ...query]) {
    if (name in fields || name === "body" || name === "workspaceId")
      throw new Error(`${id}: field ${name} is used twice`);
    fields[name] = field;
  }
  if (body !== null) fields["body"] = body.required ? body.schema : body.schema.optional();
  return {
    params: Object.keys(params),
    query: query.map(([name]) => name),
    hasBody: body !== null,
    fields,
    schema: jsonSchemaOf({ workspaceId: workspaceField, ...fields }),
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

export const WRITE_NOTE = "Changes the workspace as you, as the app would; sends no email.";
export const CREDITS_NOTE = "Costs credits in hosted mode.";

/** One route a generated tool calls, with its decision. */
export interface RouteCall {
  readonly route: RegisteredRoute;
  readonly summary: string;
  /** The route's description, or "". */
  readonly description: string;
  readonly input: RouteInput;
  readonly decision: RouteToolDecision;
}

/**
 * Calls the route as the person and answers app_url for a write; a value
 * the decision says is a person's is not sent: the answer is the screen.
 */
export async function callRoute(
  call: RouteCall,
  args: ToolArgs,
  api: WorkspaceApi,
): Promise<Record<string, unknown>> {
  const { route, input, decision } = call;
  const reason = decision.needsPerson?.(args);
  if (reason !== undefined)
    return linked(
      { changed: false, needsPerson: `${reason}: a person does this in the app.` },
      api.appUrl(filled(decision.screen ?? "/", args)),
    );
  const query: SearchParams = {};
  for (const name of input.query) query[name] = queryValue(args[name]);
  const body = input.hasBody ? args["body"] : undefined;
  const answer = await api.request(route.method, filled(route.path, args), query, body);
  if (decision.screen === undefined) return answer;
  return linked(answer, api.appUrl(filled(decision.screen, args)));
}
