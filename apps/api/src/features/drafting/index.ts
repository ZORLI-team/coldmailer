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
 */
export { checkDraft, contextCorpus, failedChecks, type CheckFailure } from "./check/checker.ts";
export { buildContext, type DraftTarget } from "./context/build.ts";
export { LAYER_KEYS, TRIM_STEPS, type DraftingContext, type LayerKey } from "./context/layers.ts";
export {
  createDraftingSources,
  draftingSources,
  type DraftingSources,
  type SourceAnswers,
  type SourceLayer,
  type SourceRequest,
} from "./context/sources.ts";
export { fitContext } from "./context/trim.ts";
export { draftReply, outdateDrafts, type DraftingDeps } from "./draft.ts";
export { DRAFTING_ERRORS } from "./errors.ts";
export { DRAFT_CHECKS, DRAFT_INPUT_REASONS, type DraftCheck } from "./events.ts";
export { generateDraft } from "./generate.ts";
export { DRAFTING_HANDLERS, drafter, outdater } from "./handlers.ts";
export { renderContext } from "./prompts/context-v1.ts";
export { DRAFT_PROMPT_VERSION } from "./prompts/draft-v1.ts";
export { rewriteDraft, type RewriteContext, type RewriteRequest } from "./rewrite.ts";
export { draftAnswerSchema, type DraftAnswer } from "./schema.ts";
export { WAITING_STATUSES } from "./store.ts";
