/**
 * `GET /v1/drafts/waiting`: the drafts waiting for approval in the
 * workspace's shared mailboxes, for those who approve them (Owners, Admins
 * and Reviewers hold `drafts.approve_shared`; AC-F030-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { DRAFTS_APPROVE_SHARED } from "../access.ts";
import { readWaitingShared } from "../read.ts";
import { approvalOf } from "./context.ts";
import { waitingPageSchema, waitingQuerySchema, waitingRecord } from "./schemas.ts";

export const waitingSharedRoute = defineRoute({
  permission: DRAFTS_APPROVE_SHARED,
  route: createRoute({
    method: "get",
    path: "/waiting",
    operationId: "listWaitingSharedDrafts",
    tags: ["drafts"],
    summary: "List the drafts waiting for approval in shared mailboxes",
    request: { query: waitingQuerySchema },
    responses: {
      200: {
        description: "A page of drafts, most recently changed first, INBOX_PAGE_SIZE at most.",
        content: { "application/json": { schema: waitingPageSchema } },
      },
      400: errorResponse("The cursor is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `drafts.approve_shared` permission."),
    },
  }),
  handler: async (c) => {
    const page = await readWaitingShared(await approvalOf(c), c.req.valid("query").before ?? null);
    return c.json({ items: page.items.map(waitingRecord), next: page.next }, 200);
  },
});
