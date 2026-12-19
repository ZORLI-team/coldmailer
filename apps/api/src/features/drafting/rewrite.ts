/**
 * Rewriting a draft on a person's instruction ("shorter", "mention the
 * QuickBooks sync"): the draft's context is built again, the model rewrites
 * the current body with the instruction, and the same checks and single
 * regeneration apply, so a rewrite can never skip them. The new version
 * records the instruction and who gave it. Only a draft that waits for
 * input or approval can be rewritten. Who may ask is decided by the route
 * that calls this (approval, T-036); the route is not built here.
 */
import { DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { and, draftVersions, drafts, eq } from "@ce/db";
import { z } from "zod";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { ModelRunner } from "../models/index.ts";
import type { BlobReader } from "../triage/read.ts";
import { buildContext } from "./context/build.ts";
import type { DraftingSources } from "./context/sources.ts";
import { DRAFTING_ERRORS } from "./errors.ts";
import { generateDraft } from "./generate.ts";
import { latestVersionOf, writeRun, type Landed } from "./store.ts";

export const rewriteRequestSchema = z.object({
  draftId: idSchema("drf"),
  instruction: z.string().trim().min(1).max(DRAFT_INSTRUCTION_MAX_CHARACTERS),
});
export type RewriteRequest = z.input<typeof rewriteRequestSchema>;

export interface RewriteContext {
  readonly runtime: EventRuntime;
  readonly runner: ModelRunner;
  readonly blobs: BlobReader;
  readonly logger: Logger;
  readonly workspaceId: Id<"ws">;
  /** The member asking. */
  readonly actor: string;
  readonly correlationId: string;
  readonly sources?: DraftingSources | undefined;
}

const REWRITABLE: readonly string[] = ["needs_input", "needs_approval"];

/** Rewrites the draft with the instruction; answers where the new version landed. */
export async function rewriteDraft(
  context: RewriteContext,
  request: RewriteRequest,
): Promise<Landed> {
  const { draftId, instruction } = parseWith(rewriteRequestSchema, request, {
    source: "rewrite request",
  });
  const { runtime, workspaceId } = context;
  const repository = runtime.db.forWorkspace(workspaceId);
  const [draft] = await repository.select(drafts, { where: eq(drafts.id, draftId), limit: 1 });
  if (draft === undefined)
    throw new AppError(DRAFTING_ERRORS.draftNotFound, { details: { draftId } });
  if (!REWRITABLE.includes(draft.status))
    throw new AppError(DRAFTING_ERRORS.notRewritable, {
      details: { draftId, status: draft.status },
    });
  const [current] = await repository.select(draftVersions, {
    where: and(eq(draftVersions.draftId, draft.id), eq(draftVersions.version, draft.version)),
    limit: 1,
  });
  const basis = {
    threadId: draft.threadId as Id<"thr">,
    mailboxId: draft.mailboxId as Id<"mbx">,
    messageId: draft.messageId as Id<"msg">,
    basisAt: draft.basisAt,
    contactId: draft.contactId as Id<"ct"> | null,
    companyId: draft.companyId as Id<"co"> | null,
    intent: draft.intent,
    mode: draft.replyMode,
  };
  const built = await buildContext(
    { repository, blobs: context.blobs, sources: context.sources },
    { ...basis, workspaceId },
  );
  const generation = await generateDraft(
    context.runner,
    {
      workspaceId,
      scope: { mailboxId: basis.mailboxId },
      actor: context.actor,
      correlationId: context.correlationId,
    },
    built.context,
    { rewrite: { instruction, body: current?.body ?? "" } },
  );
  const uow = repository.unitOfWork();
  const events: EventInput[] = [];
  const landed = writeRun(
    repository,
    {
      add: (query) => {
        uow.add(query);
      },
      emit: (type, subject, payload) => {
        events.push(
          createEvent(
            getEvent(type),
            {
              workspaceId,
              subject,
              actor: context.actor,
              correlationId: context.correlationId,
              causationId: null,
              payload,
            },
            { newId: runtime.newId, now: runtime.now },
          ),
        );
      },
    },
    {
      existing: draft,
      latest: await latestVersionOf(repository, draft.id),
      basis,
      context: built.context,
      generation,
      cause: "rewrite",
      requestedBy: context.actor,
      instruction,
    },
  );
  try {
    await commitAndDispatch(runtime, uow, events, context.logger);
  } catch (error) {
    // The version is unique per draft: another run wrote this draft first.
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(DRAFTING_ERRORS.versionChanged, { cause: error, details: { draftId } });
    throw error;
  }
  context.logger.info("drafting.rewritten", { status: landed.status, reason: landed.reason });
  return landed;
}
