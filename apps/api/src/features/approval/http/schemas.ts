/** Request and answer schemas of draft review and approval (F-030). */
import { drafts, draftVersions } from "@ce/db";
import { z } from "@hono/zod-openapi";
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import type { DraftView } from "../read.ts";
import type { VersionRow } from "../store.ts";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { DRAFT_VERSIONS, WAITING_DRAFTS } from "../read.ts";

const DRAFT_ID = idPattern("drf");
const THREAD_ID = idPattern("thr");

export const draftParamsSchema = z.object({ id: z.string().regex(DRAFT_ID) });
export const threadDraftQuerySchema = z.object({
  threadId: z
    .string()
    .regex(THREAD_ID)
    .openapi({ description: "The thread whose newest draft to read." }),
});

const version = z.number().int().positive().openapi({
  description: "The draft's version you saw; a newer one answers 409.",
});
export const versionBodySchema = z.strictObject({ version }).openapi("DraftVersionPick");
export const editBodySchema = z
  .strictObject({ version, body: z.string().min(1).max(DRAFT_BODY_MAX_CHARACTERS) })
  .openapi("DraftEdit");
export const rewriteBodySchema = z
  .strictObject({
    version,
    instruction: z.string().trim().min(1).max(DRAFT_INSTRUCTION_MAX_CHARACTERS),
  })
  .openapi("DraftRewrite");

const detailsSchema = z.object({
  language: z.string().nullable(),
  nextStep: z.string(),
  questions: z.array(
    z.object({ id: z.string(), answered: z.boolean(), sourceLayer: z.string().nullable() }),
  ),
  claims: z.array(
    z.object({
      text: z.string(),
      about: z.enum(["prospect", "product"]),
      sources: z.array(z.string()),
    }),
  ),
  unanswerable: z.array(z.string()),
  sources: z.record(z.string(), z.string()),
});

const approvalSchema = z
  .object({
    id: z.string(),
    state: z.enum(["pending", "released", "sent", "blocked", "failed", "undone", "cancelled"]),
    version: z.number().int(),
    draftedVersion: z.number().int().nullable(),
    edited: z.boolean(),
    diff: z.array(z.object({ op: z.enum(["same", "added", "removed"]), text: z.string() })),
    approvedBy: z.string(),
    approvedAt: z.number().int(),
    sendAt: z.number().int(),
    undoneBy: z.string().nullable(),
    undoneAt: z.number().int().nullable(),
    sentAt: z.number().int().nullable(),
    messageId: z.string().nullable(),
    outcomeCode: z.string().nullable(),
  })
  .openapi("DraftApproval");

const draftSchema = z
  .object({
    id: z.string(),
    threadId: z.string(),
    mailboxId: z.string(),
    messageId: z.string(),
    /** The workspace's short reply that goes out before the answer (CR-185). */
    holding: z.boolean(),
    /** One short message to someone who showed interest and went quiet (CR-196). */
    nudge: z.boolean(),
    intent: z.string(),
    replyMode: z.enum(["full", "short"]),
    status: z.enum([
      "drafting",
      "needs_input",
      "needs_approval",
      "approved",
      "sending",
      "sent",
      "discarded",
    ]),
    statusReason: z.string().nullable(),
    version: z.number().int(),
    failedChecks: z.array(z.string()),
    body: z.string().nullable(),
    details: detailsSchema.nullable(),
    drafted: z.object({ version: z.number().int(), body: z.string() }).nullable(),
    approval: approvalSchema.nullable(),
    canApprove: z.boolean(),
    rewriting: z.object({ taskId: z.string(), instruction: z.string() }).nullable().openapi({
      description:
        "The change an agent was asked to make in this version and has not made yet. The version stays as it is until then.",
    }),
    updatedAt: z.number().int(),
  })
  .openapi("Draft");

export const draftAnswerSchema = z.object({ draft: draftSchema }).openapi("DraftAnswer");
export const threadDraftAnswerSchema = z
  .object({ draft: draftSchema.nullable() })
  .openapi("ThreadDraftAnswer");

const versionSchema = z
  .object({
    version: z.number().int(),
    attempt: z.number().int(),
    status: z.enum(["passed", "failed"]),
    body: z.string(),
    details: detailsSchema,
    failedChecks: z.array(z.string()),
    instruction: z.string().nullable(),
    provider: z.string(),
    model: z.string(),
    promptVersion: z.string(),
    requestedBy: z.string(),
    createdAt: z.number().int(),
  })
  .openapi("DraftVersion");
export const versionPageSchema = listAnswer("DraftVersionPage", versionSchema, z.number().int());

export const VERSION_FIELDS = itemFields(versionSchema, {
  always: ["version"],
  table: draftVersions,
});
export const versionsQuerySchema = z.object(listQuery(DRAFT_VERSIONS, VERSION_FIELDS));

export function versionRecord(row: VersionRow) {
  return {
    version: row.version,
    attempt: row.attempt,
    status: row.status,
    body: row.body,
    details: row.details,
    failedChecks: row.failedChecks,
    instruction: row.instruction,
    provider: row.provider,
    model: row.model,
    promptVersion: row.promptVersion,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt,
  };
}

export function draftRecord(view: DraftView) {
  const { draft, current, drafted, approval, rewriting } = view;
  return {
    id: draft.id,
    threadId: draft.threadId,
    mailboxId: draft.mailboxId,
    messageId: draft.messageId,
    holding: draft.isHolding,
    nudge: draft.isNudge,
    intent: draft.intent,
    replyMode: draft.replyMode,
    status: draft.status,
    statusReason: draft.statusReason,
    version: draft.version,
    failedChecks: draft.failedChecks,
    body: current?.body ?? null,
    details: current?.details ?? null,
    drafted: drafted === null ? null : { version: drafted.version, body: drafted.body },
    approval:
      approval === null
        ? null
        : {
            id: approval.id,
            state: approval.state,
            version: approval.version,
            draftedVersion: approval.draftedVersion,
            edited: approval.edited,
            diff: approval.diff,
            approvedBy: approval.approvedBy,
            approvedAt: approval.approvedAt,
            sendAt: approval.sendAt,
            undoneBy: approval.undoneBy,
            undoneAt: approval.undoneAt,
            sentAt: approval.sentAt,
            messageId: approval.messageId,
            outcomeCode: approval.outcomeCode,
          },
    canApprove: view.canApprove,
    rewriting,
    updatedAt: draft.updatedAt,
  };
}

const waitingSchema = z
  .object({
    id: z.string(),
    threadId: z.string(),
    mailboxId: z.string(),
    intent: z.string(),
    version: z.number().int(),
    updatedAt: z.number().int(),
  })
  .openapi("WaitingDraft");
export const waitingPageSchema = listAnswer("WaitingDraftPage", waitingSchema, z.number().int(), {
  countable: true,
});

export const WAITING_FIELDS = itemFields(waitingSchema, { table: drafts });
export const waitingQuerySchema = z.object(listQuery(WAITING_DRAFTS, WAITING_FIELDS));

export function waitingRecord(row: DraftView["draft"]) {
  return {
    id: row.id,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
    intent: row.intent,
    version: row.version,
    updatedAt: row.updatedAt,
  };
}
