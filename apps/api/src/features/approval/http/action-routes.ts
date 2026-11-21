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
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import {
  coordinatorFor,
  type CoordinatorBindings,
} from "../../../objects/mailbox-coordinator/client.ts";
import { rewriteDraft } from "../../drafting/index.ts";
import { createModelRunner } from "../../models/index.ts";
import { modelsOf } from "../../models/http/context.ts";
import { DRAFTS_APPROVE } from "../access.ts";
import { approveDraft, draftFor, undoApproval } from "../approve.ts";
import { discardDraft, editDraft } from "../changes.ts";
import { APPROVAL_ERRORS } from "../errors.ts";
import { readDraft } from "../read.ts";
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

const responses = {
  200: {
    description: "The draft after the change.",
    content: { "application/json": { schema: draftAnswerSchema } },
  },
  400: errorResponse("The id or the body is invalid."),
  401: errorResponse("Not signed in."),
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

async function coordinators(): Promise<CoordinatorBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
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
      body: { required: true, content: { "application/json": { schema: versionBodySchema } } },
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
      const { MAILBOX_COORDINATOR } = await coordinators();
      await coordinatorFor(MAILBOX_COORDINATOR, draft.mailboxId as Id<"mbx">).dropReply(draft.id);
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
      body: { required: true, content: { "application/json": { schema: editBodySchema } } },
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
      "The new version passes the same checks as the first, or the draft needs your input.",
    request: {
      params: draftParamsSchema,
      body: { required: true, content: { "application/json": { schema: rewriteBodySchema } } },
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
    const { viewer } = context.approver;
    await rewriteDraft(
      {
        runtime: context.runtime,
        runner: createModelRunner(modelsOf(c)),
        blobs: c.env.BLOBS,
        logger: context.logger,
        workspaceId: viewer.workspaceId,
        actor: viewer.userId,
        correlationId: context.correlationId,
      },
      { draftId: id, instruction },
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
      body: { required: true, content: { "application/json": { schema: versionBodySchema } } },
    },
    responses,
  }),
  handler: async (c) => {
    const id = c.req.valid("param").id;
    await discardDraft(await approvalOf(c), { draftId: id, version: c.req.valid("json").version });
    return await answer(c, id);
  },
});
