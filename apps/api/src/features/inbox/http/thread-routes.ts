/**
 * `GET /v1/threads` (AC-F028-1), `GET /v1/threads/counts` (AC-F028-2),
 * `GET /v1/threads/{id}` and `PUT /v1/threads/{id}/intent` (a person picks
 * the intent of a thread labelled Needs a look, or corrects one; CR-052).
 */
import { createRoute } from "@hono/zod-openapi";
import { THREADS_LABEL, THREADS_READ_SHARED } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { filterCounts } from "../filter-counts.ts";
import { pickIntent, RESUMING } from "../intent.ts";
import { listThreads, THREADS } from "../list.ts";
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
  THREAD_FIELDS,
} from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";

export const listThreadsRoute = defineRoute({
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listThreads",
    tags: ["inbox"],
    summary: "List the threads of the mailboxes you may read, newest first",
    request: { query: threadQuerySchema },
    responses: {
      200: jsonResponse("A page of threads.", threadPageSchema),
      400: errorResponse("A filter or the cursor is invalid."),
      ...signInRefusals(THREADS_READ_SHARED),
    },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const request = await inboxOf(c);
    const read = listRead(THREADS, query, THREAD_FIELDS);
    const page = await listThreads(request, {
      mailboxes: readable(chosen(request, query)),
      filter: query.filter,
      read,
      assignedTo: query.assigned === "me" ? request.viewer.userId : null,
    });
    return c.json(
      await threadPageRecord(request.db.forWorkspace(request.viewer.workspaceId), page, read),
      200,
    );
  },
});

export const threadCountsRoute = defineRoute({
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/counts",
    operationId: "countThreads",
    tags: ["inbox"],
    summary: "Count the threads of each inbox filter",
    request: { query: countsQuerySchema },
    responses: {
      200: jsonResponse("Threads per filter, from the inbox's counters.", countsSchema),
      400: errorResponse("The view or mailbox is invalid."),
      ...signInRefusals(THREADS_READ_SHARED),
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
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getThread",
    tags: ["inbox"],
    summary: "Read a thread: its messages and its triage label",
    request: { params: threadParamsSchema },
    responses: {
      200: jsonResponse(
        "The thread, its newest messages oldest first, and its newest label.",
        threadViewSchema,
      ),
      400: errorResponse("The id is invalid."),
      401: NOT_SIGNED_IN,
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
    description: `Labels the reply as a person (kept for evaluation) and runs the intent's actions, as triage does: \`unsubscribe\` puts them on do-not-contact. An agent may not pick ${[...RESUMING].map((intent) => `\`${intent}\``).join(", ")}, which let follow-ups go on: a person picks those in the app.`,
    request: {
      params: threadParamsSchema,
      body: jsonBody(intentBodySchema),
    },
    responses: {
      200: jsonResponse("The reply's new label.", intentAnswerSchema),
      400: errorResponse("The id or the intent is invalid."),
      401: NOT_SIGNED_IN,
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
