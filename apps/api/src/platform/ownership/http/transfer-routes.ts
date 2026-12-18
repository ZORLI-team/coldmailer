/**
 * Member-leave transfers (AC-F013-3), for Owners and Admins
 * (`ownership.manage`): `GET /v1/ownership/transfers` lists the items of
 * members who left, waiting for a new owner; `POST /v1/ownership/transfers`
 * gives one leaver's items to a member the admin picks. Mailboxes stay
 * disconnected until the new owner reconnects them. Moving mailboxes is
 * sensitive, so the transfer needs a recent sign-in. Each waiting item
 * carries its label (CR-139), since the person who left is no member to name.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { OWNERSHIP_ERRORS } from "../errors.ts";
import { labelsOf } from "../labels.ts";
import { awaitingTransfer, hasItemsAwaitingTransfer } from "../store.ts";
import { assertRecipient, transferQueries } from "../transfers.ts";
import {
  resourceRecord,
  transferAnswerSchema,
  transferBodySchema,
  transferPageSchema,
  transferQuerySchema,
} from "./schemas.ts";
import { OWNERSHIP_MANAGE, signedInUser } from "./viewer.ts";

export const listTransfersRoute = defineRoute({
  permission: OWNERSHIP_MANAGE,
  route: createRoute({
    method: "get",
    path: "/transfers",
    operationId: "listPendingTransfers",
    tags: ["ownership"],
    summary: "List the items of members who left, waiting for a new owner",
    request: { query: transferQuerySchema },
    responses: {
      200: {
        description: "A page of items waiting for a new owner, by id.",
        content: { "application/json": { schema: transferPageSchema } },
      },
      400: errorResponse("The cursor is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `ownership.manage` permission."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await signedInUser(c);
    const { db } = createEventRuntime(c.env);
    const page = await awaitingTransfer(db, workspaceId, c.req.valid("query").after ?? null);
    const labels = await labelsOf(db, workspaceId, page.items);
    const items = page.items.map((item) => ({
      ...resourceRecord(item),
      label: labels.get(item.resourceId) ?? null,
    }));
    return c.json({ items, next: page.next }, 200);
  },
});

export const transferItemsRoute = defineRoute({
  permission: OWNERSHIP_MANAGE,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/transfers",
    operationId: "transferItems",
    tags: ["ownership"],
    summary: "Give a departed member's items to another member",
    request: {
      body: { required: true, content: { "application/json": { schema: transferBodySchema } } },
    },
    responses: {
      200: {
        description: "The items now owned by the recipient.",
        content: { "application/json": { schema: transferAnswerSchema } },
      },
      400: errorResponse("The body is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `ownership.manage` permission, or not signed in recently."),
      404: errorResponse("That person has no items waiting for a new owner."),
      422: errorResponse("The recipient is the person who left, or left too."),
    },
  }),
  handler: async (c) => {
    const { workspaceId, userId } = await signedInUser(c);
    const { fromUserId, toUserId } = c.req.valid("json");
    const { db } = createEventRuntime(c.env);
    if (!(await hasItemsAwaitingTransfer(db, workspaceId, fromUserId)))
      throw new AppError(OWNERSHIP_ERRORS.notAwaitingTransfer, { details: { fromUserId } });
    const request = { fromUserId, toUserId, actor: userId, correlationId: c.get("correlationId") };
    assertRecipient(request, await hasItemsAwaitingTransfer(db, workspaceId, toUserId));
    const [mailboxes, others] = await db.batch(
      transferQueries(db.forWorkspace(workspaceId), request),
    );
    const items = [...mailboxes, ...others].map(resourceRecord);
    return c.json({ fromUserId, toUserId, items }, 200);
  },
});
