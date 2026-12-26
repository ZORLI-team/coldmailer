/**
 * Acting on a draft (F-030), each with `drafts.approve` and the mailbox
 * rule of `access.ts` (AC-F030-1): approve (sent when the undo window
 * closes), undo, edit, rewrite on an instruction, and discard. Every answer
 * is the draft as `GET /v1/drafts/{id}` reads it.
 */
import { createRoute } from "@hono/zod-openapi";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Context } from "hono";
import { workerEnv } from "../../../config/index.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { coordinatorFor } from "../../../objects/mailbox-coordinator/client.ts";
import { DRAFTING_ERRORS } from "../../drafting/index.ts";
import { askToRewrite, isRewritable } from "../../tasks/replies/rewrite.ts";
import { approveDraft, draftFor, undoApproval } from "../approve.ts";
import { discardDraft, editDraft } from "../changes.ts";
import { APPROVAL_ERRORS } from "../errors.ts";
import { readDraft } from "../read.ts";
import { replyKeyOf } from "../store.ts";
import { approvalOf } from "./context.ts";
import {
  draftAnswerSchema,
  draftParamsSchema,
  draftRecord,
  editBodySchema,
  rewriteBodySchema,
  versionBodySchema,
} from "./schemas.ts";
import { AppError } from "@ce/core/errors";
import { DRAFTS_APPROVE } from "@ce/core/permissions";
import { jsonResponse, jsonBody, NOT_SIGNED_IN } from "../../../http/routes/platform/responses.ts";

const responses = {
  200: jsonResponse("The draft after the change.", draftAnswerSchema),
  400: errorResponse("The id or the body is invalid."),
  401: NOT_SIGNED_IN,
  403: errorResponse(
    "Missing `drafts.approve`, or the draft is in a mailbox whose drafts you may not approve.",
  ),
  404: errorResponse("There is no such draft you may see."),
  409: errorResponse(
    "The draft changed since you opened it, or is not in a state that allows this.",
  ),
} as const;

async function answer(c: Context<AppEnv>, draftId: string) {
  return c.json({ draft: draftRecord(await readDraft(await approvalOf(c), draftId)) }, 200);
}

export const approveRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/approve",
    operationId: "approveDraft",
    tags: ["drafts"],
    summary: "Approve a draft; it is sent in its thread when the undo window closes",
    description:
      "The reply leaves after UNDO_WINDOW_SECONDS unless it is undone first (`approval.sendAt`).",
    request: {
      params: draftParamsSchema,
      body: jsonBody(versionBodySchema),
    },
    responses,
  }),
  handler: async (c) => {
    const id = c.req.valid("param").id;
    await approveDraft(await approvalOf(c), { draftId: id, version: c.req.valid("json").version });
    return await answer(c, id);
  },
});

export const undoRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/undo",
    operationId: "undoDraftApproval",
    tags: ["drafts"],
    summary: "Undo a draft's approval while its undo window is open",
    request: { params: draftParamsSchema },
    responses,
  }),
  handler: async (c) => {
    const context = await approvalOf(c);
    const draft = await undoApproval(context, c.req.valid("param").id);
    try {
      const { MAILBOX_COORDINATOR } = await workerEnv();
      const coordinator = coordinatorFor(MAILBOX_COORDINATOR, draft.mailboxId as Id<"mbx">);
      await coordinator.dropReply(draft.id);
      // A reply put off to a later slot kept it: the mailbox's day gets it back (CR-220).
      await coordinator.releaseSlot({ key: replyKeyOf(draft.id, draft.version) });
    } catch (error) {
      // The hold finds the approval undone and releases nothing.
      const { code, kind } = toAppError(error);
      context.logger.warn("approval hold left to expire", { code, kind });
    }
    return await answer(c, draft.id);
  },
});

export const editRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "put",
    path: "/{id}/body",
    operationId: "editDraft",
    tags: ["drafts"],
    summary: "Replace a draft's text with your own; it is ready for approval",
    request: {
      params: draftParamsSchema,
      body: jsonBody(editBodySchema),
    },
    responses,
  }),
  handler: async (c) => {
    const id = c.req.valid("param").id;
    const { version, body } = c.req.valid("json");
    await editDraft(await approvalOf(c), { draftId: id, version, body });
    return await answer(c, id);
  },
});

export const rewriteRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/rewrite",
    operationId: "rewriteDraft",
    tags: ["drafts"],
    summary: "Have the draft written again following your instruction",
    description:
      "An agent of the workspace is asked to write it: the draft stays as it is, with the request in " +
      "`rewriting`, until the new version takes its place. That version passes the same checks as " +
      "the first. It is refused (`task_type.switched_off`) while agents do not answer replies.",
    request: {
      params: draftParamsSchema,
      body: jsonBody(rewriteBodySchema),
    },
    responses,
  }),
  handler: async (c) => {
    const id = c.req.valid("param").id;
    const { version, instruction } = c.req.valid("json");
    const context = await approvalOf(c);
    const draft = await draftFor(context, id);
    if (draft.version !== version)
      throw new AppError(APPROVAL_ERRORS.versionChanged, { details: { version: draft.version } });
    if (!isRewritable(draft))
      throw new AppError(DRAFTING_ERRORS.notRewritable, { details: { status: draft.status } });
    const { approver, runtime, correlationId, logger } = context;
    const { workspaceId, userId } = approver.viewer;
    await askToRewrite(
      {
        runtime,
        repository: context.db.forWorkspace(workspaceId),
        workspaceId,
        correlationId,
        logger,
      },
      draft,
      { instruction, by: userId },
    );
    return await answer(c, id);
  },
});

export const discardRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{id}/discard",
    operationId: "discardDraft",
    tags: ["drafts"],
    summary: "Discard a draft; nothing is sent",
    request: {
      params: draftParamsSchema,
      body: jsonBody(versionBodySchema),
    },
    responses,
  }),
  handler: async (c) => {
    const id = c.req.valid("param").id;
    await discardDraft(await approvalOf(c), { draftId: id, version: c.req.valid("json").version });
    return await answer(c, id);
  },
});
