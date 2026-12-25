/**
 * Starting a reply draft on request (T-088, CR-110): a thread with no open
 * draft gets one for its newest triaged message from the prospect, from
 * the person's own text (the checks an edited text gets; it lands as Needs
 * approval) or written by drafting's pipeline (`draftOnRequest`), following
 * their instruction when they give one. It is the person's (or their
 * agent's) request, so it needs what editing a draft needs: `drafts.approve`
 * and the mailbox rule of `access.ts`. It never approves or sends: the
 * draft waits for a person's approval as every draft does. Audited
 * (`draft.requested`), with `draft.created` emitted as drafting does
 * (cause `rewrite`: a person's instruction, not triage).
 */
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import {
  and,
  desc,
  draftVersions,
  drafts,
  eq,
  inArray,
  messages,
  threads,
  triageResults,
  type DraftReplyMode,
  type Row,
} from "@ce/db";
import { ANSWER_REPLY } from "@ce/core/tasks";
import type { DraftBasis, DraftRequest, Landed } from "../drafting/index.ts";
import { agentsDo } from "../tasks/replies/setting.ts";
import { INTENT_TABLE, type TriageIntent } from "../triage/index.ts";
import { auditRow, dispatchAll, scopeOf, type ApprovalContext } from "./approve.ts";
import { authorizeApproval } from "./access.ts";
import { checkedBody } from "./changes.ts";
import { APPROVAL_ERRORS } from "./errors.ts";
import { draftEvent } from "./events.ts";
import type { DraftRow } from "./store.ts";
import { writtenText } from "./written.ts";

/** A draft that is still open: being written, waiting, approved or being sent. */
const OPEN = ["drafting", "needs_input", "needs_approval", "approved", "sending"] as const;
/** Intents after which nothing may be sent in the thread (drafting discards on the first two). */
const CLOSING: readonly string[] = ["not_interested", "unsubscribe", "bounce"];
/** Intents of a machine's answer: replying would only reach the auto-responder (CR-139). */
const AUTOMATIC: readonly string[] = ["auto_reply", "out_of_office"];

export interface StartRequest {
  readonly threadId: string;
  /** The reply's text, written by the person or their agent. */
  readonly body: string | null;
  /** What the drafting model should do, when it writes the reply. */
  readonly instruction: string | null;
}

/** Drafting's pipeline, as the route runs it with the request's model runner. */
export type DraftWriter = (request: DraftRequest) => Promise<Landed>;

function modeOf(intent: string): DraftReplyMode {
  const row = Object.hasOwn(INTENT_TABLE, intent) ? INTENT_TABLE[intent as TriageIntent] : null;
  return row?.reply === "short" ? "short" : "full";
}

/** The message the new draft answers, after every refusal of the route's 409s. */
async function basisFor(context: ApprovalContext, threadId: string): Promise<DraftBasis> {
  const { runtime, approver } = context;
  const repository = runtime.db.forWorkspace(approver.viewer.workspaceId);
  const [thread] = await repository.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  if (thread === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resourceType: "thread" } });
  await authorizeApproval(runtime.db, approver, thread.mailboxId, thread.id);
  const [open] = await repository.select(drafts, {
    where: and(eq(drafts.threadId, thread.id), inArray(drafts.status, [...OPEN])),
    limit: 1,
  });
  if (open !== undefined)
    throw new AppError(APPROVAL_ERRORS.draftOpen, { details: { draftId: open.id } });
  const [newest] = await repository.select(messages, {
    where: and(
      eq(messages.threadId, thread.id),
      eq(messages.direction, "inbound"),
      eq(messages.status, "received"),
    ),
    orderBy: [desc(messages.sentAt), desc(messages.createdAt)],
    limit: 1,
  });
  if (newest === undefined) throw new AppError(APPROVAL_ERRORS.nothingToAnswer);
  const [label] = await repository.select(triageResults, {
    where: eq(triageResults.messageId, newest.id),
    limit: 1,
  });
  if (label?.status !== "completed" || label.intent === null)
    throw new AppError(APPROVAL_ERRORS.nothingToAnswer);
  if (CLOSING.includes(label.intent))
    throw new AppError(APPROVAL_ERRORS.threadClosed, { details: { intent: label.intent } });
  if (AUTOMATIC.includes(label.intent))
    throw new AppError(APPROVAL_ERRORS.automaticReply, { details: { intent: label.intent } });
  const [answered] = await repository.select(drafts, {
    where: and(eq(drafts.messageId, newest.id), eq(drafts.isHolding, false)),
    limit: 1,
  });
  if (answered !== undefined)
    throw new AppError(APPROVAL_ERRORS.alreadyAnswered, {
      details: { draftId: answered.id, status: answered.status },
    });
  return {
    threadId: thread.id as Id<"thr">,
    mailboxId: thread.mailboxId as Id<"mbx">,
    messageId: newest.id as Id<"msg">,
    basisAt: newest.sentAt ?? newest.createdAt,
    contactId: thread.contactId as Id<"ct"> | null,
    companyId: thread.companyId as Id<"co"> | null,
    intent: label.intent,
    mode: modeOf(label.intent),
  };
}

function requested(
  context: ApprovalContext,
  draft: Pick<DraftRow, "id">,
  after: Record<string, unknown>,
) {
  return auditRow(context, "draft.requested", draft as DraftRow, { before: {}, after });
}

/** Stores the person's text (or their agent's, checked) as a new draft's first version. */
async function startFromBody(
  context: ApprovalContext,
  basis: DraftBasis,
  text: string,
): Promise<Id<"drf">> {
  const { runtime, approver } = context;
  const repository = runtime.db.forWorkspace(approver.viewer.workspaceId);
  const body = checkedBody(text);
  const written = await writtenText(context, basis, body);
  const { mode, ...rest } = basis;
  const row = {
    id: newId("drf"),
    ...rest,
    replyMode: mode,
    status: written.status,
    statusReason: written.statusReason,
    version: 1,
    failedChecks: written.failedChecks,
    outdatedAt: null,
    isHolding: false,
  } satisfies Omit<Row<typeof drafts>, "workspaceId" | "createdAt" | "updatedAt">;
  const event = draftEvent(scopeOf(context), "draft.created", row, {
    messageId: basis.messageId,
    contactId: basis.contactId,
    companyId: basis.companyId,
    version: 1,
    status: written.status,
    reason: written.statusReason,
    cause: "rewrite",
    failedChecks: written.failedChecks,
  });
  const uow = repository.unitOfWork();
  uow.add(repository.insert(drafts, row));
  uow.add(
    repository.insert(draftVersions, {
      draftId: row.id,
      version: 1,
      attempt: 1,
      status: written.version.status,
      body,
      details: {
        language: null,
        nextStep: "",
        questions: [],
        claims: [],
        unanswerable: [],
        sources: {},
      },
      failedChecks: written.failedChecks,
      trims: [],
      instruction: null,
      provider: written.version.provider,
      model: written.version.model,
      promptVersion: written.version.promptVersion,
      requestedBy: approver.viewer.userId,
    }),
  );
  uow.add(requested(context, row, { status: row.status, version: 1, written: written.written }));
  uow.emit(event);
  await uow.commit();
  await dispatchAll(context, [event]);
  context.logger.info("approval.requested", {
    written: written.written,
    characters: body.length,
    failedChecks: written.failedChecks,
  });
  return row.id;
}

/** Starts the thread's reply draft; answers its id. */
export async function startDraft(
  context: ApprovalContext,
  request: StartRequest,
  write: DraftWriter,
): Promise<Id<"drf">> {
  const basis = await basisFor(context, request.threadId);
  try {
    if (request.body !== null) return await startFromBody(context, basis, request.body);
    if (
      await agentsDo(
        context.runtime.db.forWorkspace(context.approver.viewer.workspaceId),
        ANSWER_REPLY,
      )
    )
      throw new AppError(APPROVAL_ERRORS.textNeeded);
    const landed = await write({
      basis,
      instruction: request.instruction,
      alongside: (draft) => [
        requested(
          context,
          { id: draft.draftId },
          {
            status: draft.status,
            version: draft.version,
            written: "model",
            instruction: request.instruction !== null,
          },
        ),
      ],
    });
    return landed.draftId;
  } catch (error) {
    // A draft for the same message was written a moment ago (by triage, or another request).
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(APPROVAL_ERRORS.draftOpen, { cause: error, details: {} });
    throw error;
  }
}
