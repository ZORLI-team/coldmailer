/**
 * Drafting's events (F-029): `draft.created`, `draft.outdated` and
 * `draft.check_failed`, registered in `@ce/core/events` (topic `ai`). Their
 * payloads carry ids, versions, statuses and check codes only. The check
 * codes and input reasons are kept here as well; `catalog.test.ts` keeps
 * them identical to the catalog's.
 */
import type { Id } from "@ce/core/ids";
import type { Row, drafts } from "@ce/db";

/** `question_unanswered`, `wrong_language` and `no_next_step`, are on drafts from before CR-186 only. */
export const DRAFT_CHECKS = Object.freeze([
  "prospect_claim_uncited",
  "product_claim_unmatched",
  "unknown_source",
  "unsupported_figure",
  "price_not_published",
  "commitment_conflict",
  "price_currency_differs",
  "link_not_allowed",
  "question_unanswered",
  "too_long",
  "wrong_language",
  "signature_in_body",
  "no_next_step",
  "banned_phrase",
] as const);
export type DraftCheck = (typeof DRAFT_CHECKS)[number];

/** All but `check_failed` are on drafts from before CR-186 only, which had no text. */
export const DRAFT_INPUT_REASONS = Object.freeze([
  "check_failed",
  "invalid_output",
  "no_model",
  "spend_cap",
] as const);
export type DraftInputReason = (typeof DRAFT_INPUT_REASONS)[number];

export type DraftCause = "triage" | "redraft" | "rewrite" | "holding" | "nudge";

/** The checks in the catalog's order, each once. */
export function inCheckOrder(checks: Iterable<DraftCheck>): DraftCheck[] {
  const set = new Set(checks);
  return DRAFT_CHECKS.filter((check) => set.has(check));
}

export interface EventSink {
  emit(type: string, subject: string, payload: Record<string, unknown>): void;
}

type DraftRow = Pick<
  Row<typeof drafts>,
  "id" | "threadId" | "mailboxId" | "messageId" | "contactId" | "companyId"
>;

function idsOf(draft: DraftRow) {
  return {
    draftId: draft.id as Id<"drf">,
    threadId: draft.threadId as Id<"thr">,
    mailboxId: draft.mailboxId as Id<"mbx">,
  };
}

export function emitCreated(
  sink: EventSink,
  draft: DraftRow,
  landed: {
    version: number;
    status: "needs_approval" | "needs_input";
    reason: DraftInputReason | null;
    cause: DraftCause;
    failedChecks: readonly DraftCheck[];
  },
): void {
  sink.emit("draft.created", `draft:${draft.id}`, {
    ...idsOf(draft),
    messageId: draft.messageId,
    contactId: draft.contactId,
    companyId: draft.companyId,
    version: landed.version,
    status: landed.status,
    reason: landed.reason,
    cause: landed.cause,
    failedChecks: [...landed.failedChecks],
  });
}

export function emitOutdated(
  sink: EventSink,
  draft: DraftRow & { version: number },
  messageId: Id<"msg">,
): void {
  sink.emit("draft.outdated", `draft:${draft.id}`, {
    ...idsOf(draft),
    messageId,
    version: draft.version,
  });
}

export function emitCheckFailed(
  sink: EventSink,
  draft: DraftRow,
  failed: {
    version: number;
    attempt: number;
    checks: readonly DraftCheck[];
    regenerating: boolean;
  },
): void {
  sink.emit("draft.check_failed", `draft:${draft.id}`, {
    ...idsOf(draft),
    version: failed.version,
    attempt: failed.attempt,
    checks: [...failed.checks],
    regenerating: failed.regenerating,
  });
}
