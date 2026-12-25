/**
 * `GET /v1/drafts/waiting`: the drafts waiting for approval in the
 * workspace's shared mailboxes, for those who approve them (Owners, Admins
 * and Reviewers hold `drafts.approve_shared`; AC-F030-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { DRAFTS_APPROVE_SHARED } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { readWaitingShared, WAITING_DRAFTS } from "../read.ts";
import { approvalOf } from "./context.ts";
import { waitingPageSchema, waitingQuerySchema, waitingRecord, WAITING_FIELDS } from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";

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
      200: jsonResponse("A page of drafts, most recently changed first.", waitingPageSchema),
      400: errorResponse("The cursor is invalid."),
      ...signInRefusals(DRAFTS_APPROVE_SHARED),
    },
  }),
  handler: async (c) => {
    const read = listRead(WAITING_DRAFTS, c.req.valid("query"), WAITING_FIELDS);
    const { rows, ...next } = await readWaitingShared(await approvalOf(c), read);
    return c.json({ items: read.trim(rows.map(waitingRecord)), ...next }, 200);
  },
});
