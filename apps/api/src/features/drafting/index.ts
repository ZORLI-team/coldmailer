/**
 * Reply drafting (F-029): when triage labels a reply whose intent asks for
 * an answer, a draft is written from the ten context layers of
 * docs/REFERENCE.md (trimmed in the documented order), checked by code, and
 * written once more when a check fails; a second failure, or no model,
 * lands it as Needs your input. A new message from the prospect moves a
 * waiting draft back to drafting until it is written again. Rows are in
 * `drafts` and `draft_versions`. For the features that follow:
 *
 * - approval (T-036) approves, edits or discards drafts in `needs_approval`
 *   or `needs_input`, sends the current version's body with `send()`
 *   (purpose `reply`, key `<draft id>:<version>`, the signature added by
 *   `send`), stores the diff against `draft_versions`, and offers rewrites
 *   through `rewriteDraft`; reminders start from `draft.created`;
 * - the inbox screens (T-037) show the current version, its failed checks
 *   and the claims with their sources (`details.sources` maps labels to
 *   stored ids);
 * - notifications (T-038) tell the approver on `draft.created` with
 *   `needs_approval`;
 * - offers (T-043), research (T-048), sequences (T-049), prospects (T-047),
 *   workspace memory and the voice and scheduling settings fill their layers
 *   with `draftingSources.define(layer, name, load)`.
 *
 * `draftOnRequest` (T-088) writes a new draft when a person (or their
 * agent) asks for one in a thread that has none, with the same pipeline.
 *
 * `rewriteDraft` and `draftOnRequest` here are charged in hosted mode (F-050, AC-F050-1): credits
 * are held before the rewrite and settled at the Workers AI tokens it used;
 * without enough credits it is refused with 402
 * `billing.insufficient_credits` and the draft stays as it was. Drafting on
 * `triage.completed` is charged in `handlers.ts`.
 */
import { BILLING_DRAFT_CREDITS } from "@ce/core/constants";
import { workerBilling } from "../../platform/billing/index.ts";
import { draftOnRequest as requested, type DraftRequest } from "./request.ts";
import { rewriteDraft as rewrite, type RewriteContext, type RewriteRequest } from "./rewrite.ts";
import type { Landed } from "./store.ts";

export { agentReplyFailures, writtenOnce, type AgentReply } from "./agent-reply.ts";
export { checkDraft, contextCorpus, failedChecks, type CheckFailure } from "./check/checker.ts";
export { buildContext, type DraftTarget } from "./context/build.ts";
export {
  LAYER_KEYS,
  TRIM_STEPS,
  type AttributeItem,
  type AttributesLayer,
  type DraftingContext,
  type LayerKey,
} from "./context/layers.ts";
export {
  createDraftingSources,
  draftingSources,
  type DraftingSources,
  type SourceAnswers,
  type SourceLayer,
  type SourceRequest,
} from "./context/sources.ts";
export { fitContext } from "./context/trim.ts";
export {
  draftReply,
  landReply,
  outdateDrafts,
  type DraftingDeps,
  type ReplyWriter,
  type TriagedReply,
} from "./draft.ts";
export { newerMessages } from "./owed.ts";
export { DRAFTING_ERRORS } from "./errors.ts";
export { DRAFT_CHECKS, DRAFT_INPUT_REASONS, type DraftCheck } from "./events.ts";
export { generateDraft } from "./generate.ts";
export { DRAFTING_HANDLERS, drafter, outdater } from "./handlers.ts";
export { renderContext } from "./prompts/context-v3.ts";
export { DRAFT_PROMPT_VERSION } from "./prompts/draft-v3.ts";
export type { DraftRequest } from "./request.ts";
export type { RewriteContext, RewriteRequest } from "./rewrite.ts";

/** Rewrites the draft with the instruction, charged to the workspace's credits (hosted mode). */
export async function rewriteDraft(
  context: RewriteContext,
  request: RewriteRequest,
): Promise<Landed> {
  const work = {
    key: `rewrite:${context.correlationId}`,
    credits: BILLING_DRAFT_CREDITS,
    description: "Reply draft rewrite",
  };
  return await workerBilling().charge(context.workspaceId, work, (charge) =>
    rewrite({ ...context, runner: charge.runner(context.runner) }, request),
  );
}

/** Writes a new draft on a person's request, charged to the workspace's credits (hosted mode). */
export async function draftOnRequest(
  context: RewriteContext,
  request: DraftRequest,
): Promise<Landed> {
  const work = {
    key: `request:${context.correlationId}`,
    credits: BILLING_DRAFT_CREDITS,
    description: "Reply draft on request",
  };
  return await workerBilling().charge(context.workspaceId, work, (charge) =>
    requested({ ...context, runner: charge.runner(context.runner) }, request),
  );
}
export { draftAnswerSchema, type DraftAnswer } from "./schema.ts";
export { WAITING_STATUSES, type DraftBasis, type Landed } from "./store.ts";
export { replyVoiceSection, schedulingSource, voiceSource } from "./voice.ts";
export { checkWrittenText, type WrittenTextDeps } from "./written-text.ts";
