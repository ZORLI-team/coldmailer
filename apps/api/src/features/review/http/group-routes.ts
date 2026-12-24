/**
 * First emails approved in groups (CR-185), registered as
 * `/v1/email-groups`: what can be grouped, one group with its sample, and a
 * person's decisions about it. An email of the sample is approved as any
 * other (`approveAngle`). Reading needs `resources.read`; deciding needs
 * `drafts.approve`.
 */
import { createRoute, type z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { apiBaseOf } from "../../sequences/http/context.ts";
import { approveRest, sendBack, stopGroup, undoGroup, visibleGroup } from "../groups/decide.ts";
import { startGroup } from "../groups/start.ts";
import { groupsView, groupView } from "../groups/view.ts";
import { reviewContextOf } from "./context.ts";
import {
  approveRestSchema,
  groupParamsSchema,
  groupSchema,
  groupsSchema,
  sendBackSchema,
  startGroupSchema,
  stopGroupSchema,
} from "./group-schemas.ts";
import { DRAFTS_APPROVE, RESOURCES_READ } from "./review-routes.ts";

const TAGS = ["review"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  400: errorResponse("The request is not valid."),
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});
const notFound = errorResponse(
  "No such group, or its persona is not one you may see (`email_group.not_found`).",
);

type Group = z.infer<typeof groupSchema>;

async function shown(c: Context<AppEnv>, id: string): Promise<Group> {
  const context = await reviewContextOf(c);
  const group = await visibleGroup(context, context.member, id);
  return await groupView(context, context.member, group);
}

const listGroupsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listEmailGroups",
    tags: TAGS,
    summary: "First emails that can be approved together, and the newest groups",
    responses: { 200: json("The groups.", groupsSchema), ...refusals(RESOURCES_READ) },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    return c.json(await groupsView(context, context.member), 200);
  },
});

const startGroupRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "startEmailGroup",
    tags: TAGS,
    summary: "Group a campaign's waiting first emails, to approve them by reading a sample",
    description:
      "Only emails that passed every check and nobody changed. The sample is picked at random. Answers the group being read when there is one of the same campaign and version. Nothing is approved.",
    request: { body: body(startGroupSchema) },
    responses: {
      201: json("The group with its sample.", groupSchema),
      ...refusals(DRAFTS_APPROVE),
      404: errorResponse("No such campaign you may see (`campaign.not_found`)."),
      409: errorResponse("The campaign is archived (`campaign.archived`)."),
      422: errorResponse("Fewer than two emails can be approved together (`email_group.too_few`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const group = await startGroup(context, context.member, c.req.valid("json"));
    return c.json(await groupView(context, context.member, group), 201);
  },
});

const getGroupRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getEmailGroup",
    tags: TAGS,
    summary: "A group of first emails: its sample, and what is left to do",
    request: { params: groupParamsSchema },
    responses: {
      200: json("The group.", groupSchema),
      ...refusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => c.json(await shown(c, c.req.valid("param").id), 200),
});

const approveRestRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/approve",
    operationId: "approveEmailGroup",
    tags: TAGS,
    summary: "Approve the rest of a group, once every email of its sample is approved",
    description:
      "Each email goes through the same checks as when it is approved alone. One that is refused leaves the group and waits in Review. This goes on after the answer; read the group to follow it.",
    request: { params: groupParamsSchema, body: body(approveRestSchema) },
    responses: {
      202: json("The rest is being approved.", groupSchema),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse(
        "The sample is not read (`email_group.sample_unread`), an email of it was changed (`email_group.edits_unanswered`), or the group is stopped or finished (`email_group.wrong_state`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    await approveRest(context, context.member, id, {
      editsOnlyThere: c.req.valid("json").editsOnlyThere ?? false,
      baseUrl: apiBaseOf(c),
    });
    return c.json(await shown(c, id), 202);
  },
});

const stopGroupRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/stop",
    operationId: "stopEmailGroup",
    tags: TAGS,
    summary: "Stop a group being read; what was approved stays approved",
    request: { params: groupParamsSchema, body: body(stopGroupSchema) },
    responses: {
      200: json("Stopped. The rest waits in Review.", groupSchema),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse("The group is not being read (`email_group.wrong_state`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    await stopGroup(context, context.member, id, c.req.valid("json").note ?? null);
    return c.json(await shown(c, id), 200);
  },
});

const sendBackRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/send-back",
    operationId: "sendBackEmailGroup",
    tags: TAGS,
    summary: "Give the waiting emails of a stopped group back to the agents, to be written again",
    request: { params: groupParamsSchema, body: body(sendBackSchema) },
    responses: {
      200: json("Each email is a task again, with your reason in it.", groupSchema),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse(
        "The group is not stopped (`email_group.wrong_state`), or agents do not write first emails here (`email_group.no_agents`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    await sendBack(context, context.member, id, c.req.valid("json").note);
    return c.json(await shown(c, id), 200);
  },
});

const undoGroupRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/undo",
    operationId: "undoEmailGroup",
    tags: TAGS,
    summary: "Take back the approvals of a group whose emails are not sent yet",
    description:
      "The emails wait in Review again. This goes on after the answer; read the group to follow it.",
    request: { params: groupParamsSchema },
    responses: {
      202: json("The approvals are being taken back.", groupSchema),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse("The group is not approved or stopped (`email_group.wrong_state`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    await undoGroup(context, context.member, id, apiBaseOf(c));
    return c.json(await shown(c, id), 202);
  },
});

export const emailGroupRoutes = [
  listGroupsRoute,
  startGroupRoute,
  getGroupRoute,
  approveRestRoute,
  stopGroupRoute,
  sendBackRoute,
  undoGroupRoute,
];
