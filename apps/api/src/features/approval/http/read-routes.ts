/**
 * `GET /v1/drafts?threadId=` (a thread's newest draft), `GET /v1/drafts/{id}`
 * and `GET /v1/drafts/{id}/versions`: what the inbox's composer shows, for
 * anyone who may read the thread (`threads.read_shared`).
 */
import { createRoute } from "@hono/zod-openapi";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { THREADS_READ } from "../../inbox/http/index.ts";
import { readDraft, readThreadDraft, readVersions } from "../read.ts";
import { approvalOf } from "./context.ts";
import {
  draftAnswerSchema,
  draftParamsSchema,
  draftRecord,
  threadDraftAnswerSchema,
  threadDraftQuerySchema,
  versionPageSchema,
  versionRecord,
  versionsQuerySchema,
} from "./schemas.ts";

const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(
  "Missing the `threads.read_shared` permission, or the mailbox is private.",
);

export const threadDraftRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getThreadDraft",
    tags: ["drafts"],
    summary: "Read a thread's newest reply draft",
    request: { query: threadDraftQuerySchema },
    responses: {
      200: {
        description: "The draft with its current text, or null when the thread has none.",
        content: { "application/json": { schema: threadDraftAnswerSchema } },
      },
      400: errorResponse("The thread id is invalid."),
      401: signedOut,
      403: forbidden,
      404: errorResponse("There is no such thread you may see."),
    },
  }),
  handler: async (c) => {
    const view = await readThreadDraft(await approvalOf(c), c.req.valid("query").threadId);
    return c.json({ draft: view === null ? null : draftRecord(view) }, 200);
  },
});

export const getDraftRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getDraft",
    tags: ["drafts"],
    summary: "Read a reply draft",
    description:
      "The current text, the checks it failed, the newest text the model wrote, the newest approval with its difference, and whether you may approve it.",
    request: { params: draftParamsSchema },
    responses: {
      200: {
        description: "The draft.",
        content: { "application/json": { schema: draftAnswerSchema } },
      },
      400: errorResponse("The id is invalid."),
      401: signedOut,
      403: forbidden,
      404: errorResponse("There is no such draft you may see."),
    },
  }),
  handler: async (c) => {
    const view = await readDraft(await approvalOf(c), c.req.valid("param").id);
    return c.json({ draft: draftRecord(view) }, 200);
  },
});

export const draftVersionsRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/versions",
    operationId: "listDraftVersions",
    tags: ["drafts"],
    summary: "List a draft's versions, newest first",
    description:
      "Every version written: by the model (with its model and prompt version), a rewrite (with the instruction) or a person's edit.",
    request: { params: draftParamsSchema, query: versionsQuerySchema },
    responses: {
      200: {
        description: "A page of versions, INBOX_PAGE_SIZE at most.",
        content: { "application/json": { schema: versionPageSchema } },
      },
      400: errorResponse("The id or the cursor is invalid."),
      401: signedOut,
      403: forbidden,
      404: errorResponse("There is no such draft you may see."),
    },
  }),
  handler: async (c) => {
    const page = await readVersions(
      await approvalOf(c),
      c.req.valid("param").id,
      c.req.valid("query").before ?? null,
    );
    return c.json({ items: page.items.map(versionRecord), next: page.next }, 200);
  },
});
