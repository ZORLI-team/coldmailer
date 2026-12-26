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
 * Routes whose decisions name one group share a tool, one action each
 * (`route-groups.ts`, CR-125); a decision may name a value that is a
 * person's after all (`needsPerson`), answered with the screen instead.
 */
import type { RouteConfig } from "@hono/zod-openapi";
import { z } from "zod";
import { registeredRoutes, type RegisteredRoute } from "../../http/registry.ts";
import type { Api } from "../../http/types.ts";
import type { AgentTool } from "../../platform/buildbase/index.ts";
import type { WorkspaceApi } from "../workspace-api.ts";
import type { LinkDecision, RouteToolDecision } from "./decision-kinds.ts";
import { AGENT_DECISIONS } from "./decisions.ts";
import { defineOutreachTool, defineRawOutreachTool, workspaceField } from "./define.ts";
import { linked } from "./links.ts";
import { callRoute, CREDITS_NOTE, routeInputOf, WRITE_NOTE, type RouteCall } from "./route-call.ts";
import { groupedToolOf } from "./route-groups.ts";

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

function routeTool(call: RouteCall) {
  const { summary, description, decision } = call;
  const notes = [
    `${summary}.`,
    description,
    decision.access === "write" ? (decision.note ?? WRITE_NOTE) : "",
    decision.credits === true ? CREDITS_NOTE : "",
  ];
  return defineRawOutreachTool({
    name: decision.name ?? snakeCase(describedOf(call.route)?.id ?? ""),
    title: summary,
    description: notes.filter((note) => note !== "").join(" "),
    access: decision.access,
    ...(decision.destructive === true ? { destructive: true } : {}),
    ...(decision.openWorld === true ? { openWorld: true } : {}),
    inputSchema: call.input.schema,
    run: (args: Record<string, unknown>, api: WorkspaceApi) => callRoute(call, args, api),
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
    description: `Answers the app screen where a person does what an agent may not: it takes a password, secret or key, starts or restarts email, changes what a person approved, needs a fresh sign-in, or judges agents' work or what stops a mailbox. Actions: ${names.join(", ")}. Link only; changes nothing.`,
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

function callOf(route: RegisteredRoute, config: RouteConfig, decision: RouteToolDecision) {
  const { id, summary } = describedOf(route) ?? { id: "", summary: "" };
  const input = routeInputOf(id, config);
  return { route, summary, description: config.description ?? "", input, decision };
}

/** The route tools, the grouped ones and `get_app_link`, from `routes` and their decisions. */
export function routeToolsOf(routes: readonly RegisteredRoute[]): AgentTool[] {
  const tools: AgentTool[] = [];
  const links: LinkAction[] = [];
  const groups = new Map<string, RouteCall[]>();
  for (const route of routes) {
    const described = describedOf(route);
    const decision = described === null ? undefined : AGENT_DECISIONS[described.id];
    if (described === null || decision === undefined || route.config === null) continue;
    if (decision.tool !== undefined) continue;
    if (decision.access === "link")
      links.push({ action: snakeCase(described.id), summary: described.summary, decision });
    else if (decision.access === "never") continue;
    else if (decision.group === undefined)
      tools.push(routeTool(callOf(route, route.config, decision)));
    else
      groups.set(decision.group.name, [
        ...(groups.get(decision.group.name) ?? []),
        callOf(route, route.config, decision),
      ]);
  }
  for (const calls of groups.values()) tools.push(groupedToolOf(calls));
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
