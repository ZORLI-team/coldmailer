/**
 * `angle.drafted` (F-040), made as the catalog defines it: subject
 * `contact:<id>`, the contact, company, persona version and research run,
 * where the angle landed (`ready` or `flagged`), how many tries it took and
 * the checks each one failed; never its words, which stay in the row.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id, IdFactory } from "@ce/core/ids";

/** The code checks of an angle, as `angle.drafted` v2 lists them. */
export const ANGLE_CHECKS = Object.freeze([
  "slot_missing",
  "slot_unknown",
  "data_missing",
  "claim_uncited",
  "unknown_source",
  "quote_not_found",
  "claim_not_in_email",
  "unsupported_figure",
  "too_many_words",
  "too_many_links",
  "sentence_incomplete",
] as const);
export type AngleCheck = (typeof ANGLE_CHECKS)[number];

/**
 * Why an angle is flagged for a person, as `angle.drafted` v2 lists them. All but `check_failed` are
 * on first emails from before CR-186 only, which had no text.
 */
export const ANGLE_FLAG_REASONS = Object.freeze([
  "check_failed",
  "invalid_output",
  "spend_cap",
  "no_model",
] as const);
export type AngleFlagReason = (typeof ANGLE_FLAG_REASONS)[number];

export interface AngleEventContext {
  readonly newId: IdFactory;
  readonly now: () => number;
  readonly actor: string | null;
  readonly correlationId: string;
}

export interface AngleDrafted {
  readonly contactId: string;
  readonly companyId: string;
  readonly personaId: string;
  readonly personaVersion: number;
  readonly runId: string;
  readonly status: "ready" | "flagged";
  readonly attempts: number;
  readonly reason: AngleFlagReason | null;
  /** The checks the last try failed. */
  readonly failedChecks: readonly AngleCheck[];
  /** The checks each try failed, in order: an empty list for one that passed (CR-173). */
  readonly attemptChecks: readonly (readonly AngleCheck[])[];
}

export function angleDrafted(
  context: AngleEventContext,
  workspaceId: Id<"ws">,
  angle: AngleDrafted,
): EventInput {
  return createEvent(
    getEvent("angle.drafted", 2),
    {
      workspaceId,
      subject: `contact:${angle.contactId}`,
      actor: context.actor,
      correlationId: context.correlationId,
      causationId: null,
      payload: {
        contactId: angle.contactId,
        companyId: angle.companyId,
        personaId: angle.personaId,
        personaVersion: angle.personaVersion,
        runId: angle.runId,
        status: angle.status,
        attempts: angle.attempts,
        reason: angle.reason,
        failedChecks: [...new Set(angle.failedChecks)],
        attemptChecks: angle.attemptChecks.map((checks) => [...new Set(checks)]),
      },
    },
    { newId: context.newId, now: context.now },
  );
}
