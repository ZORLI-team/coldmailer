/** `GET /v1/search` (AC-F028-3): threads whose messages match, newest first. */
import { createRoute } from "@hono/zod-openapi";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { listThreads } from "../list.ts";
import { parseSearch, searchConditions } from "../search.ts";
import { readable } from "../visible.ts";
import { chosen, inboxOf, withAddresses } from "./context.ts";
import { searchQuerySchema, threadPageRecord, threadPageSchema } from "./schemas.ts";
import { THREADS_READ } from "./thread-routes.ts";

export const searchThreadsRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "searchThreads",
    tags: ["inbox"],
    summary: "Search the threads of the mailboxes you may read",
    request: { query: searchQuerySchema },
    responses: {
      200: {
        description: "A page of matching threads, newest activity first.",
        content: { "application/json": { schema: threadPageSchema } },
      },
      400: errorResponse("The query, a filter or the cursor is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `threads.read_shared` permission."),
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
    const page = await listThreads(request, {
      mailboxes: search.mailboxes,
      filter: query.filter,
      before: query.before ?? null,
      assignedTo: query.assigned === "me" ? request.viewer.userId : null,
      where: search.where,
    });
    return c.json(
      await threadPageRecord(request.db.forWorkspace(request.viewer.workspaceId), page),
      200,
    );
  },
});
