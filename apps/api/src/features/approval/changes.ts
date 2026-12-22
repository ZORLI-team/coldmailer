/**
 * A person changing a draft before approving it (F-030): editing its text,
 * which stores a new version written by the person (kept apart from the
 * model's for the edited-versus-drafted difference) and makes it ready for
 * approval; and discarding it (`draft.discarded`, reason `person`). Only a
 * draft that waits (being written, needs input, needs approval) can be
 * edited or discarded; an approved one is undone first. Rewrites on an
 * instruction go through drafting's `rewriteDraft`, with its checks.
 */
import { DRAFT_BODY_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import { and, draftReminders, draftVersions, drafts, eq, inArray } from "@ce/db";
import {
  auditRow,
  changed,
  dispatchAll,
  draftFor,
  retract,
  scopeOf,
  type ApprovalContext,
} from "./approve.ts";
import { APPROVAL_ERRORS } from "./errors.ts";
import { waitingAgain } from "./reminders.ts";
import { draftEvent } from "./events.ts";
import { versionOf, type DraftRow } from "./store.ts";
import { basisOfDraft, writtenText } from "./written.ts";

const EDITABLE = ["needs_input", "needs_approval"] as const;
const DISCARDABLE = ["drafting", "needs_input", "needs_approval"] as const;
/** Template slot syntax, which a reply's text cannot carry (`send` renders it as a template). */
const SLOT_OPEN = "{{";

export function checkedBody(body: string): string {
  const text = body.trim();
  if (text.length === 0 || text.length > DRAFT_BODY_MAX_CHARACTERS || text.includes(SLOT_OPEN))
    throw new AppError(APPROVAL_ERRORS.bodyInvalid, { details: { characters: text.length } });
  return text;
}

function expectVersion(draft: DraftRow, version: number): void {
  if (draft.version !== version)
    throw new AppError(APPROVAL_ERRORS.versionChanged, { details: { version: draft.version } });
}

/** Stores the person's text (or their agent's, checked) as the draft's next version. */
export async function editDraft(
  context: ApprovalContext,
  request: { draftId: string; version: number; body: string },
): Promise<DraftRow> {
  const { runtime, approver } = context;
  const repository = runtime.db.forWorkspace(approver.viewer.workspaceId);
  const draft = await draftFor(context, request.draftId);
  if (!(EDITABLE as readonly string[]).includes(draft.status))
    throw new AppError(APPROVAL_ERRORS.notWaiting, { details: { status: draft.status } });
  expectVersion(draft, request.version);
  const body = checkedBody(request.body);
  const written = await writtenText(context, basisOfDraft(draft), body);
  const current = await versionOf(repository, draft.id, draft.version);
  const version = draft.version + 1;
  const details = current?.details ?? {
    language: null,
    nextStep: "",
    questions: [],
    claims: [],
    unanswerable: [],
    sources: {},
  };
  const next = {
    status: written.status,
    statusReason: written.statusReason,
    version,
    failedChecks: written.failedChecks,
  };
  try {
    const results = await runtime.db.batch([
      repository.update(
        drafts,
        next,
        and(eq(drafts.id, draft.id), eq(drafts.version, draft.version)),
      ),
      repository.insert(draftVersions, {
        draftId: draft.id,
        version,
        attempt: 1,
        status: written.version.status,
        body,
        details,
        failedChecks: written.failedChecks,
        trims: [],
        instruction: null,
        provider: written.version.provider,
        model: written.version.model,
        promptVersion: written.version.promptVersion,
        requestedBy: approver.viewer.userId,
      }),
      auditRow(context, "draft.edited", draft, {
        before: { status: draft.status, version: draft.version },
        after: { status: next.status, version, written: written.written },
      }),
    ]);
    if (results[0].length === 0) throw new AppError(CORE_ERRORS.conflict);
  } catch (error) {
    // The version is unique per draft: someone changed it first.
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(APPROVAL_ERRORS.versionChanged, {
        cause: error,
        details: { draftId: draft.id },
      });
    throw error;
  }
  // One that waited for input starts waiting for approval now: its reminders start (CR-139).
  if (draft.status === "needs_input" && next.status === "needs_approval")
    await runtime.db.batch(await waitingAgain(runtime, context.logger, draft, runtime.now()));
  context.logger.info("approval.edited", {
    version,
    characters: body.length,
    written: written.written,
    failedChecks: written.failedChecks,
  });
  return { ...draft, ...next };
}

/** Discards the draft: nothing is sent in its place. */
export async function discardDraft(
  context: ApprovalContext,
  request: { draftId: string; version: number },
): Promise<DraftRow> {
  const { runtime, approver } = context;
  const repository = runtime.db.forWorkspace(approver.viewer.workspaceId);
  const draft = await draftFor(context, request.draftId);
  if (!(DISCARDABLE as readonly string[]).includes(draft.status))
    throw new AppError(APPROVAL_ERRORS.notWaiting, { details: { status: draft.status } });
  expectVersion(draft, request.version);
  const event = draftEvent(scopeOf(context), "draft.discarded", draft, {
    version: draft.version,
    reason: "person",
  });
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      drafts,
      { status: "discarded", statusReason: "person" },
      and(
        eq(drafts.id, draft.id),
        eq(drafts.version, draft.version),
        inArray(drafts.status, [...DISCARDABLE]),
      ),
    ),
  );
  uow.add(runtime.db.forInstance().delete(draftReminders, eq(draftReminders.draftId, draft.id)));
  uow.add(
    auditRow(context, "draft.discarded", draft, {
      before: { status: draft.status, version: draft.version },
      after: { status: "discarded", version: draft.version },
    }),
  );
  uow.emit(event);
  const results = await uow.commit();
  // Changed a moment ago (redrafted or approved): its event is taken back.
  if (changed(results, 0) === 0) {
    await runtime.db.batch([retract(repository, event.id)]);
    throw new AppError(APPROVAL_ERRORS.versionChanged, { details: { draftId: draft.id } });
  }
  await dispatchAll(context, [event]);
  context.logger.info("approval.discarded", { version: draft.version });
  return { ...draft, status: "discarded", statusReason: "person" };
}
