/**
 * Reply drafting events (F-029, built by T-035), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry ids, the version, statuses and check codes, never the draft's text,
 * the prospect's mail or what a check found (those stay in `draft_versions`).
 * Subject: `draft:<id>`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** The code checks a draft must pass (docs/REFERENCE.md, Drafting context). */
export const DRAFT_CHECK_VALUES = Object.freeze([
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

/** Why a draft needs a person's input: its checks failed. */
export const DRAFT_INPUT_REASONS = Object.freeze([
  "check_failed",
  // Only on rows from before the built-in AI was removed (CR-186).
  "invalid_output",
  "no_model",
  "spend_cap",
] as const);

/** What started a drafting run: a triaged reply, a newer reply, a person's rewrite
 * instruction, an answer that takes long, with the workspace's own words, or
 * someone who showed interest and went quiet. */
export const DRAFT_CAUSES = Object.freeze([
  "triage",
  "redraft",
  "rewrite",
  "holding",
  "nudge",
] as const);

const ids = {
  draftId: idSchema("drf"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
};
const version = z.number().int().nonnegative();
const checks = z.array(z.enum(DRAFT_CHECK_VALUES));

export const DRAFTING_EVENTS = Object.freeze({
  /**
   * A drafting run ended: the draft's current version passed every check
   * (`needs_approval`) or needs a person (`needs_input`, with the reason
   * and, for `check_failed`, the checks the last version failed). `version`
   * is at least 1. `messageId` is the prospect's
   * message it answers.
   */
  draftCreated: defineEvent(
    "draft.created",
    1,
    z.strictObject({
      ...ids,
      messageId: idSchema("msg"),
      contactId: idSchema("ct").nullable(),
      companyId: idSchema("co").nullable(),
      version,
      status: z.enum(["needs_approval", "needs_input"]),
      reason: z.enum(DRAFT_INPUT_REASONS).nullable(),
      cause: z.enum(DRAFT_CAUSES),
      failedChecks: checks,
    }),
    { topic: "ai" },
  ),
  /**
   * A new message from the prospect (`messageId`) arrived while the draft
   * waited; it is back to `drafting` and is written again once the message
   * is triaged.
   */
  draftOutdated: defineEvent(
    "draft.outdated",
    1,
    z.strictObject({ ...ids, messageId: idSchema("msg"), version }),
    { topic: "ai" },
  ),
  /**
   * A version failed its code checks. `regenerating` is true when it is
   * written once more (DRAFT_MAX_REGENERATIONS), false when the draft lands
   * as Needs your input.
   */
  draftCheckFailed: defineEvent(
    "draft.check_failed",
    1,
    z.strictObject({
      ...ids,
      version,
      attempt: z.number().int().positive(),
      checks: checks.min(1),
      regenerating: z.boolean(),
    }),
    { topic: "ai" },
  ),
});
