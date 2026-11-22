/**
 * Drafting a reply on a person's request (T-088, CR-110): a thread that has
 * no open draft gets one written for its newest triaged message from the
 * prospect, by the same pipeline as triage's (the ten context layers, the
 * code checks and the single regeneration), following the person's
 * instruction when they give one. The draft lands as Needs approval or
 * Needs your input, as any draft does; nothing is sent. Who may ask, and
 * which message it answers, is decided by approval's route that calls this.
 * The rows, the caller's audit row and the events commit together; a draft
 * for the same message written a moment earlier (by triage or another
 * request) makes the commit fail as a conflict.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { ScopedQuery } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { buildContext } from "./context/build.ts";
import { generateDraft } from "./generate.ts";
import type { RewriteContext } from "./rewrite.ts";
import { writeRun, type DraftBasis, type Landed } from "./store.ts";

export interface DraftRequest {
  /** The message the reply answers, and how triage labelled it. */
  readonly basis: DraftBasis;
  /** What the person asks the reply to do, or null for the reply triage would get. */
  readonly instruction: string | null;
  /** Rows the caller commits with the draft, such as its audit entry, once it knows where it landed. */
  readonly alongside: (landed: Landed) => readonly ScopedQuery<unknown>[];
}

/** Writes a new draft for `request.basis`; answers where it landed. */
export async function draftOnRequest(
  context: RewriteContext,
  request: DraftRequest,
): Promise<Landed> {
  const { runtime, workspaceId } = context;
  const { basis, instruction } = request;
  const repository = runtime.db.forWorkspace(workspaceId);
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
    // The drafting prompt carries a person's instruction as a rewrite of an empty draft.
    { rewrite: instruction === null ? null : { instruction, body: "" } },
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
      existing: null,
      basis,
      context: built.context,
      generation,
      // A person's instruction, not triage: the person asking is told nothing they did themselves.
      cause: "rewrite",
      requestedBy: context.actor,
      instruction,
    },
  );
  for (const query of request.alongside(landed)) uow.add(query);
  await commitAndDispatch(runtime, uow, events, context.logger);
  context.logger.info("drafting.requested", { status: landed.status, reason: landed.reason });
  return landed;
}
