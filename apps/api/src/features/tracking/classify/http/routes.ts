/**
 * A message's opens and clicks with their labels (F-047), at
 * `/v1/tracking/messages/{messageId}/activity` (`resources.read`): people
 * only by default (AC-F047-2), every event with `include=all`. Only for a
 * message in the member's own or a shared mailbox.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../../http/routes/platform/responses.ts";
import { eq, messages } from "@ce/db";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { defineRoute } from "../../../../http/registry.ts";
import { errorResponse } from "../../../../http/routes/platform/error-schema.ts";
import { signedInUser } from "../../../../platform/ownership/http/viewer.ts";
import { visibleMailboxes } from "../../../inbox/visible.ts";
import { messageActivity } from "../activity.ts";
import { CLASSIFY_ERRORS } from "../errors.ts";
import { activityParamsSchema, activityQuerySchema, activitySchema } from "./schemas.ts";

export const messageActivityRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/messages/{messageId}/activity",
    operationId: "getMessageTrackingActivity",
    tags: ["tracking"],
    summary: "A sent message's opens and clicks, labelled machine or person",
    description:
      "Only opens and clicks labelled A person or Likely a person unless `include=all`. Opens are never used for decisions.",
    request: { params: activityParamsSchema, query: activityQuerySchema },
    responses: {
      200: jsonResponse("The message's opens and clicks, newest first.", activitySchema),
      400: errorResponse("The query is not valid."),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("No message the member may see has this id."),
    },
  }),
  handler: async (c) => {
    const { messageId } = c.req.valid("param");
    const { include } = c.req.valid("query");
    const { workspaceId, userId } = await signedInUser(c);
    // As results do: the member's own and shared mailboxes, never members' private ones.
    const viewer = { workspaceId, userId, isAdmin: false, adminsReadPrivateContent: false };
    const db = createEventRuntime(c.env).db;
    const workspace = db.forWorkspace(viewer.workspaceId);
    const [message] = await workspace.select(messages, {
      where: eq(messages.id, messageId),
      limit: 1,
    });
    const visible = await visibleMailboxes(db, c.env.CACHE, viewer);
    if (message === undefined || !visible.some((mailbox) => mailbox.id === message.mailboxId))
      throw new AppError(CLASSIFY_ERRORS.messageNotFound, { details: { messageId } });
    return c.json(await messageActivity(workspace, messageId, include), 200);
  },
});
