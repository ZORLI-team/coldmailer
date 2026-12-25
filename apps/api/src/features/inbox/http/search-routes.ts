/** `GET /v1/search` (AC-F028-3): threads whose messages match, newest first. */
import { createRoute } from "@hono/zod-openapi";
import { THREADS_READ_SHARED } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { listThreads, THREADS } from "../list.ts";
import { parseSearch, searchConditions } from "../search.ts";
import { readable } from "../visible.ts";
import { chosen, inboxOf, withAddresses } from "./context.ts";
import { searchQuerySchema, threadPageRecord, threadPageSchema, THREAD_FIELDS } from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";

export const searchThreadsRoute = defineRoute({
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "searchThreads",
    tags: ["inbox"],
    summary: "Search the threads of the mailboxes you may read",
    request: { query: searchQuerySchema },
    responses: {
      200: jsonResponse("A page of matching threads, newest activity first.", threadPageSchema),
      400: errorResponse("The query, a filter or the cursor is invalid."),
      ...signInRefusals(THREADS_READ_SHARED),
    },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const request = await inboxOf(c);
    const { workspaceId } = request.viewer;
    const mailboxes = await withAddresses(
      request.db,
      workspaceId,
      readable(chosen(request, query)),
    );
    const search = searchConditions(
      request.db.forWorkspace(workspaceId),
      parseSearch(query.q),
      mailboxes,
    );
    const read = listRead(THREADS, query, THREAD_FIELDS);
    const page = await listThreads(request, {
      mailboxes: search.mailboxes,
      filter: query.filter,
      read,
      assignedTo: query.assigned === "me" ? request.viewer.userId : null,
      where: search.where,
    });
    return c.json(
      await threadPageRecord(request.db.forWorkspace(request.viewer.workspaceId), page, read),
      200,
    );
  },
});
