/**
 * `POST /v1/threads/{id}/draft` (T-088, CR-110): starts a reply draft in a
 * thread that has no open one, from the caller's text or written by the
 * drafting pipeline following an optional instruction. It needs what
 * editing a draft needs (`drafts.approve` and the mailbox rule), and never
 * approves or sends: the draft waits for a person's approval. Registered
 * under `/v1/threads` in `src/http/routes/index.ts`.
 */
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { createRoute, z } from "@hono/zod-openapi";
import type { ApiRoute } from "../../../http/registry.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { draftOnRequest } from "../../drafting/index.ts";
import { createModelRunner } from "../../models/index.ts";
import { modelsOf } from "../../models/http/context.ts";
import { DRAFTS_APPROVE } from "../access.ts";
import { readDraft } from "../read.ts";
import { startDraft } from "../start.ts";
import { approvalOf } from "./context.ts";
import { draftAnswerSchema, draftRecord } from "./schemas.ts";

const THREAD_ID = /^thr_[0-9A-HJKMNP-TV-Z]{26}$/;

const threadParamsSchema = z.object({ id: z.string().regex(THREAD_ID) });

export const startDraftBodySchema = z
  .strictObject({
    body: z.string().min(1).max(DRAFT_BODY_MAX_CHARACTERS).optional().openapi({
      description:
        "The reply's text. It passes the checks an edited text does and is ready for approval.",
    }),
    instruction: z.string().trim().min(1).max(DRAFT_INSTRUCTION_MAX_CHARACTERS).optional().openapi({
      description:
        "Without `body`: what the drafting model should do. It writes the reply with the same context and checks as any draft.",
    }),
  })
  .refine((value) => value.body === undefined || value.instruction === undefined, {
    error: "Give the reply's text or an instruction, not both.",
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
      "Answers the thread's newest triaged message from the prospect. With `body` the text is " +
      "the reply (Needs approval). Without it, where the workspace's agents answer replies, it is " +
      "refused (`approval.text_needed`); otherwise the drafting pipeline writes it, following " +
      "`instruction` when given (Needs approval, or Needs your input when its checks fail). " +
      "Nothing is sent: a person approves the draft.",
    request: {
      params: threadParamsSchema,
      body: { required: true, content: { "application/json": { schema: startDraftBodySchema } } },
    },
    responses: {
      201: {
        description: "The new draft.",
        content: { "application/json": { schema: draftAnswerSchema } },
      },
      400: errorResponse("The id or the body is invalid."),
      401: errorResponse("Not signed in."),
      402: errorResponse("Not enough credits for the model to write it (hosted mode)."),
      403: errorResponse(
        "Missing `drafts.approve`, or the thread is in a mailbox whose drafts you may not approve.",
      ),
      404: errorResponse("There is no such thread you may see."),
      409: errorResponse(
        "The thread has an open draft (`approval.draft_open`), no labelled message from the " +
          "prospect (`approval.nothing_to_answer`), a closing one (`approval.thread_closed`), an " +
          "automatic one (`approval.automatic_reply`), no `body` where agents write the replies " +
          "(`approval.text_needed`), or " +
          "its newest message was already answered (`approval.already_answered`).",
      ),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const { body, instruction } = c.req.valid("json");
    const context = await approvalOf(c);
    const { viewer } = context.approver;
    const draftId = await startDraft(
      context,
      { threadId: id, body: body ?? null, instruction: instruction ?? null },
      (request) =>
        draftOnRequest(
          {
            runtime: context.runtime,
            runner: createModelRunner(modelsOf(c)),
            blobs: c.env.BLOBS,
            logger: context.logger,
            workspaceId: viewer.workspaceId,
            actor: viewer.userId,
            correlationId: context.correlationId,
          },
          request,
        ),
    );
    return c.json({ draft: draftRecord(await readDraft(context, draftId)) }, 201);
  },
});

export const threadDraftRoutes: readonly ApiRoute[] = [startDraftRoute];
