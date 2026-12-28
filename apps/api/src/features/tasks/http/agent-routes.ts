/** The agents at work, for people (CR-185), under `/v1/task-agents`: see, pause and limit them. */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import { DRAFTS_APPROVE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { agentsAtWork, pausesOf } from "../list.ts";
import type { TaskContext, TaskViewer } from "../context.ts";
import { unattendedNow } from "../work/unattended.ts";
import { changePause, limitAgent } from "../pause.ts";
import { requestOf } from "./context.ts";
import { invalid, TAGS } from "./parts.ts";
import {
  agentLimitSchema,
  agentParamsSchema,
  agentsSchema,
  pauseSchema,
  pausesSchema,
} from "./schemas.ts";
import { agentView } from "./views.ts";

async function agentsAnswer(context: TaskContext, viewer: TaskViewer) {
  const [agents, pauses, { connected, waiting, lastScheduledAt }] = await Promise.all([
    agentsAtWork(context, viewer),
    pausesOf(context),
    unattendedNow(context),
  ]);
  return { items: agents.map(agentView), pauses, connected, waiting, lastScheduledAt };
}

const listAgentsRoute = defineRoute({
  chooses: itemsOf(agentsSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listTaskAgents",
    tags: TAGS,
    summary: "See the agents at work: what each does now, and what is paused",
    responses: {
      200: jsonResponse("The agents that called lately, newest call first.", agentsSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    return c.json(await agentsAnswer(context, viewer), 200);
  },
});

const pauseRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/pause",
    operationId: "pauseTaskAgents",
    tags: TAGS,
    summary: "Pause or resume one agent, a person's agents, a type of task, or everything",
    description:
      "No new task is given out while paused. An agent may still hand in what it holds; take the task back to stop that.",
    request: { body: jsonBody(pauseSchema) },
    responses: {
      200: jsonResponse("What is paused now.", pausesSchema),
      400: invalid,
      ...signInRefusals(DRAFTS_APPROVE),
      404: errorResponse("No such agent or type (`task_agent.not_found`, `task_type.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    await changePause(context, viewer.userId, c.req.valid("json"));
    return c.json(await pausesOf(context), 200);
  },
});

const limitRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "put",
    path: "/{agentId}/types",
    operationId: "limitTaskAgent",
    tags: TAGS,
    summary: "Limit an agent to some types of task",
    request: { params: agentParamsSchema, body: jsonBody(agentLimitSchema) },
    responses: {
      200: jsonResponse("The agents.", agentsSchema),
      400: invalid,
      ...signInRefusals(DRAFTS_APPROVE),
      404: errorResponse("No such agent (`task_agent.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    await limitAgent(context, c.req.valid("param").agentId, c.req.valid("json").typeIds);
    return c.json(await agentsAnswer(context, viewer), 200);
  },
});

export const taskAgentRoutes: readonly ApiRoute[] = [listAgentsRoute, pauseRoute, limitRoute];
