/**
 * The calls of an agent at work (CR-185), under `/v1/tasks`: ask for the
 * next task, send a result, show it is still there, give the task back.
 * They need `offers.update`, as adding tasks does.
 */
import { createRoute } from "@hono/zod-openapi";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { r2PageCache } from "../../../workflows/research/fetch/cache.ts";
import { offerPageFetch } from "../../offers/index.ts";
import type { AgentRow } from "../context.ts";
import { agentOf, callingAgent, seen } from "../work/agents.ts";
import { answer, type TaskOutcome } from "../work/answer.ts";
import { giveBack, keepHold } from "../work/giveback.ts";
import { slowedDown } from "../work/pace.ts";
import { pageLooker } from "../work/pages.ts";
import { submitResult } from "../work/submit.ts";
import { takeNext } from "../work/take.ts";
import { requestOf, type TaskRequest } from "./context.ts";
import { taskParamsSchema } from "./schemas.ts";
import {
  giveBackSchema,
  holdSchema,
  nextSchema,
  outcomeSchema,
  resultSchema,
} from "./work-schemas.ts";
import { TAGS } from "./parts.ts";

const answers = {
  200: jsonResponse(
    "What happened, in `code` and `message`, and what to do now, in `next_step`.",
    outcomeSchema,
  ),
  400: INVALID_BODY,
  ...signInRefusals(OFFERS_UPDATE),
};

/** Runs `act` as the agent with this number, or answers that the product does not know it. */
async function asAgent(
  env: object,
  { context, viewer }: TaskRequest,
  agentId: string,
  act: (agent: AgentRow) => Promise<TaskOutcome>,
): Promise<TaskOutcome> {
  const agent = await agentOf(context, viewer.userId, agentId);
  if (agent === null) return answer(context, "assistant.unknown");
  const slowed = await slowedDown(env, context, agent.id);
  if (slowed !== null) return slowed;
  return await act(await seen(context, agent));
}

const nextRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/next",
    operationId: "takeNextTask",
    tags: TAGS,
    summary: "Take the next task, with everything needed to do it",
    description:
      "Picks the most urgent task this agent can do and holds it for that agent alone. The first answer gives the agent its number.",
    request: { body: jsonBody(nextSchema) },
    responses: answers,
  }),
  handler: async (c) => {
    const request = await requestOf(c);
    const { context, viewer } = request;
    const input = c.req.valid("json");
    const agent = await callingAgent(context, viewer.userId, input.request_id, {
      agentId: input.agent,
      name: input.name,
      tools: input.tools,
      scheduled: input.scheduled,
    });
    if (agent === null) return c.json(answer(context, "assistant.unknown"), 200);
    const slowed = await slowedDown(c.env, context, agent.id);
    if (slowed !== null) return c.json(slowed, 200);
    const outcome = await takeNext(context, agent, viewer, {
      requestId: input.request_id,
      typeIds: input.type_ids,
      canWait: input.can_wait,
    });
    return c.json(outcome, 200);
  },
});

const resultRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{taskId}/result",
    operationId: "sendTaskResult",
    tags: TAGS,
    summary: "Send a task's result, or save a part of it",
    description:
      "Every field is checked, and all problems come back at once. Fields that pass are kept. Sending the same result twice changes nothing.",
    request: { params: taskParamsSchema, body: jsonBody(resultSchema) },
    responses: answers,
  }),
  handler: async (c) => {
    const request = await requestOf(c);
    const { taskId } = c.req.valid("param");
    const { agent: agentId, ...input } = c.req.valid("json");
    const { context, viewer } = request;
    const pages = pageLooker(offerPageFetch, r2PageCache(c.env.BLOBS, context.runtime.now));
    const outcome = await asAgent(c.env, request, agentId, (agent) =>
      submitResult(context, agent, viewer, { taskId, ...input }, pages),
    );
    return c.json(outcome, 200);
  },
});

const holdRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{taskId}/hold",
    operationId: "holdTask",
    tags: TAGS,
    summary: "Keep a task you are still working on",
    description: "Starts the hold again from now. Use it on work that takes long.",
    request: { params: taskParamsSchema, body: jsonBody(holdSchema) },
    responses: answers,
  }),
  handler: async (c) => {
    const request = await requestOf(c);
    const { agent: agentId, attempt } = c.req.valid("json");
    const { taskId } = c.req.valid("param");
    const outcome = await asAgent(c.env, request, agentId, (agent) =>
      keepHold(request.context, agent, request.viewer, { taskId, attempt }),
    );
    return c.json(outcome, 200);
  },
});

const giveBackRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{taskId}/give-back",
    operationId: "giveBackTask",
    tags: TAGS,
    summary: "Give a task back, saying why",
    description:
      "Another agent, a later try or a person goes on from what was saved. The note tells them what was tried.",
    request: { params: taskParamsSchema, body: jsonBody(giveBackSchema) },
    responses: answers,
  }),
  handler: async (c) => {
    const request = await requestOf(c);
    const { agent: agentId, ...input } = c.req.valid("json");
    const { taskId } = c.req.valid("param");
    const outcome = await asAgent(c.env, request, agentId, (agent) =>
      giveBack(request.context, agent, request.viewer, { taskId, ...input }),
    );
    return c.json(outcome, 200);
  },
});

export const workRoutes: readonly ApiRoute[] = [nextRoute, resultRoute, holdRoute, giveBackRoute];
