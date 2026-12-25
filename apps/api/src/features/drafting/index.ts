/**
 * Reply drafts (F-029): when a reply's label asks for an answer, an agent of
 * the workspace writes it (CR-185) from the context layers of
 * docs/REFERENCE.md (trimmed in the documented order), and code checks it;
 * one that fails lands as Needs your input. A new message from the prospect
 * moves a waiting draft back to drafting until it is written again. Rows are
 * in `drafts` and `draft_versions`. Beside it:
 *
 * - approval (T-036) approves, edits or discards drafts in `needs_approval`
 *   or `needs_input`, sends the current version's body with `send()`
 *   (purpose `reply`, key `<draft id>:<version>`, the signature added by
 *   `send`) and stores the diff against `draft_versions`; reminders start
 *   from `draft.created`;
 * - the inbox screens (T-037) show the current version, its failed checks
 *   and the claims with their sources (`details.sources` maps labels to
 *   stored ids);
 * - notifications (T-038) tell the approver on `draft.created` with
 *   `needs_approval`;
 * - offers (T-043), research (T-048), sequences (T-049), prospects (T-047),
 *   workspace memory and the voice and scheduling settings fill their layers
 *   with `draftingSources.define(layer, name, load)`;
 * - a rewrite and an answer to a reply are tasks (`features/tasks/replies`).
 */
export { agentReplyFailures, type AgentReply } from "./agent-reply.ts";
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
export { landReply, outdateDrafts, type ReplyWriter, type TriagedReply } from "./draft.ts";
export { newerMessages } from "./owed.ts";
export { DRAFTING_ERRORS } from "./errors.ts";
export { DRAFT_CHECKS, DRAFT_INPUT_REASONS, type DraftCheck } from "./events.ts";
export { DRAFTING_HANDLERS, drafter, outdater } from "./handlers.ts";
export { renderContext } from "./context/render.ts";
export type { CheckedAnswer, DraftAnswer } from "./answer.ts";
export { WAITING_STATUSES, type DraftBasis, type Landed } from "./store.ts";
export { replyVoiceSection, schedulingSource, voiceOf, voiceSource } from "./voice.ts";
export { checkWrittenText, type WrittenTextDeps } from "./written-text.ts";
