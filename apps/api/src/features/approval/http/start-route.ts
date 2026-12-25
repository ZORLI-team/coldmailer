/**
 * `POST /v1/threads/{id}/draft` (T-088, CR-110): starts a reply draft in a
 * thread that has no open one, from the caller's text. It needs what
 * editing a draft needs (`drafts.approve` and the mailbox rule), and never
 * approves or sends: the draft waits for a person's approval. Registered
 * under `/v1/threads` in `src/http/routes/index.ts`.
 */
import { DRAFT_BODY_MAX_CHARACTERS } from "@ce/core/constants";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { idPattern } from "@ce/core/ids";
import { jsonResponse, jsonBody, NOT_SIGNED_IN } from "../../../http/routes/platform/responses.ts";
import { createRoute, z } from "@hono/zod-openapi";
import type { ApiRoute } from "../../../http/registry.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { readDraft } from "../read.ts";
import { startDraft } from "../start.ts";
import { approvalOf } from "./context.ts";
import { draftAnswerSchema, draftRecord } from "./schemas.ts";

const THREAD_ID = idPattern("thr");

const threadParamsSchema = z.object({ id: z.string().regex(THREAD_ID) });

export const startDraftBodySchema = z
  .strictObject({
    body: z.string().min(1).max(DRAFT_BODY_MAX_CHARACTERS).openapi({
      description:
        "The reply's text. It passes the checks an edited text does and is ready for approval.",
    }),
  })
  .openapi("DraftStart");

export const startDraftRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/draft",
    operationId: "startThreadDraft",
    tags: ["drafts"],
    summary: "Start a reply draft in a thread that has none; it waits for approval",
    description:
      "Answers the thread's newest labelled message from the prospect with `body`. Nothing is " +
      "sent: a person approves the draft.",
    request: {
      params: threadParamsSchema,
      body: jsonBody(startDraftBodySchema),
    },
    responses: {
      201: jsonResponse("The new draft.", draftAnswerSchema),
      400: errorResponse("The id or the body is invalid."),
      401: NOT_SIGNED_IN,
      403: errorResponse(
        "Missing `drafts.approve`, or the thread is in a mailbox whose drafts you may not approve.",
      ),
      404: errorResponse("There is no such thread you may see."),
      409: errorResponse(
        "The thread has an open draft (`approval.draft_open`), no labelled message from the " +
          "prospect (`approval.nothing_to_answer`), a closing one (`approval.thread_closed`), an " +
          "automatic one (`approval.automatic_reply`), or " +
          "its newest message was already answered (`approval.already_answered`).",
      ),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const context = await approvalOf(c);
    const draftId = await startDraft(context, { threadId: id, body: c.req.valid("json").body });
    return c.json({ draft: draftRecord(await readDraft(context, draftId)) }, 201);
  },
});

export const threadDraftRoutes: readonly ApiRoute[] = [startDraftRoute];
