/**
 * `GET /v1/threads` (AC-F028-1), `GET /v1/threads/counts` (AC-F028-2),
 * `GET /v1/threads/{id}` and `PUT /v1/threads/{id}/intent` (a person picks
 * the intent of a thread labelled Needs a look, or corrects one; CR-052).
 */
import { createRoute } from "@hono/zod-openapi";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { filterCounts } from "../filter-counts.ts";
import { pickIntent } from "../intent.ts";
import { listThreads } from "../list.ts";
import { readThread } from "../thread.ts";
import { readable } from "../visible.ts";
import { chosen, inboxOf } from "./context.ts";
import {
  countsQuerySchema,
  countsSchema,
  intentAnswerSchema,
  intentBodySchema,
  messageRecord,
  threadPageSchema,
  threadParamsSchema,
  threadQuerySchema,
  threadPageRecord,
  threadRecord,
  threadViewSchema,
  triageRecord,
} from "./schemas.ts";

export const THREADS_READ = "threads.read_shared";
export const THREADS_LABEL = "threads.label";

const signedOut = errorResponse("Not signed in.");

export const listThreadsRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listThreads",
    tags: ["inbox"],
    summary: "List the threads of the mailboxes you may read, newest first",
    request: { query: threadQuerySchema },
    responses: {
      200: {
        description: "A page of threads, INBOX_PAGE_SIZE at most.",
        content: { "application/json": { schema: threadPageSchema } },
      },
      400: errorResponse("A filter or the cursor is invalid."),
      401: signedOut,
      403: errorResponse("Missing the `threads.read_shared` permission."),
    },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const request = await inboxOf(c);
    const page = await listThreads(request, {
      mailboxes: readable(chosen(request, query)),
      filter: query.filter,
      before: query.before ?? null,
      assignedTo: query.assigned === "me" ? request.viewer.userId : null,
    });
    return c.json(
      await threadPageRecord(request.db.forWorkspace(request.viewer.workspaceId), page),
      200,
    );
  },
});

export const threadCountsRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/counts",
    operationId: "countThreads",
    tags: ["inbox"],
    summary: "Count the threads of each inbox filter",
    request: { query: countsQuerySchema },
    responses: {
      200: {
        description: "Threads per filter, from the inbox's counters.",
        content: { "application/json": { schema: countsSchema } },
      },
      400: errorResponse("The view or mailbox is invalid."),
      401: signedOut,
      403: errorResponse("Missing the `threads.read_shared` permission."),
    },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const request = await inboxOf(c);
    const ids = chosen(request, query).map((mailbox) => mailbox.id);
    return c.json({ counts: await filterCounts(request.db, request.viewer.workspaceId, ids) }, 200);
  },
});

export const getThreadRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getThread",
    tags: ["inbox"],
    summary: "Read a thread: its messages and its triage label",
    request: { params: threadParamsSchema },
    responses: {
      200: {
        description: "The thread, its newest messages oldest first, and its newest label.",
        content: { "application/json": { schema: threadViewSchema } },
      },
      400: errorResponse("The id is invalid."),
      401: signedOut,
      403: errorResponse("Missing the permission, or the thread is in a private mailbox."),
      404: errorResponse("There is no such thread you may see."),
    },
  }),
  handler: async (c) => {
    const request = await inboxOf(c);
    const view = await readThread(request, c.env.BLOBS, c.req.valid("param").id);
    return c.json(
      {
        thread: threadRecord(view.thread),
        messages: view.messages.map(messageRecord),
        triage: view.triage === null ? null : triageRecord(view.triage),
      },
      200,
    );
  },
});

export const pickIntentRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "put",
    path: "/{id}/intent",
    operationId: "pickThreadIntent",
    tags: ["inbox"],
    summary: "Pick the intent of a thread's newest reply",
    description:
      "Labels the reply as a person (kept for evaluation) and runs the intent's actions, as triage does.",
    request: {
      params: threadParamsSchema,
      body: { required: true, content: { "application/json": { schema: intentBodySchema } } },
    },
    responses: {
      200: {
        description: "The reply's new label.",
        content: { "application/json": { schema: intentAnswerSchema } },
      },
      400: errorResponse("The id or the intent is invalid."),
      401: signedOut,
      403: errorResponse(
        "Missing the `threads.label` permission, the mailbox is private, or an agent picked a label that lets follow-ups go on (`inbox.agent_may_not_resume`).",
      ),
      404: errorResponse("There is no such thread you may see."),
      409: errorResponse("No reply in the thread was triaged."),
    },
  }),
  handler: async (c) => {
    const request = await inboxOf(c);
    const row = await pickIntent(request, {
      threadId: c.req.valid("param").id,
      intent: c.req.valid("json").intent,
      byAgent: c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER,
    });
    return c.json({ triage: triageRecord(row) }, 200);
  },
});
