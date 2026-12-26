/**
 * `PUT /v1/threads/{id}/assignee` (CR-139): who works a shared mailbox's
 * thread, for people who send from shared mailboxes (`mailboxes.send_shared`):
 * they take a free thread or give back their own; anything else also needs
 * `ownership.manage` (assign.ts).
 */
import { createRoute } from "@hono/zod-openapi";
import { MAILBOXES_SEND_SHARED, OWNERSHIP_MANAGE } from "@ce/core/permissions";
import { jsonResponse, jsonBody, NOT_SIGNED_IN } from "../../../http/routes/platform/responses.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute, holdsPermission } from "../../../http/registry.ts";
import { assignThread } from "../assign.ts";
import { inboxOf } from "./context.ts";
import { assigneeAnswerSchema, assigneeBodySchema, threadParamsSchema } from "./schemas.ts";

export const assignThreadRoute = defineRoute({
  permission: MAILBOXES_SEND_SHARED,
  route: createRoute({
    method: "put",
    path: "/{id}/assignee",
    operationId: "assignThread",
    tags: ["inbox"],
    summary: "Set who works a shared mailbox's thread",
    description:
      "The assignee may approve the thread's drafts. Take a free thread or give back your own; assigning anyone else also needs `ownership.manage`.",
    request: {
      params: threadParamsSchema,
      body: jsonBody(assigneeBodySchema),
    },
    responses: {
      200: jsonResponse("The thread's assignee now.", assigneeAnswerSchema),
      400: errorResponse("The id or the body is invalid."),
      401: NOT_SIGNED_IN,
      403: errorResponse(
        "Missing the permission, or the change is someone else's to make (`inbox.assign_not_allowed`).",
      ),
      404: errorResponse("There is no such thread you may see."),
      422: errorResponse("The thread is in a private mailbox (`inbox.not_shared`)."),
    },
  }),
  handler: async (c) => {
    const request = await inboxOf(c);
    const answer = await assignThread(request, {
      threadId: c.req.valid("param").id,
      assignee: c.req.valid("json").userId,
      assignsOthers: await holdsPermission(c, OWNERSHIP_MANAGE),
    });
    return c.json(answer, 200);
  },
});
