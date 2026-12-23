/**
 * The angle writer's event (F-040, built by T-051), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit.
 * `angle.drafted` says an angle (use case, pain hypothesis, the first
 * email's slot texts and its numbered claims) was written for one contact
 * from one research run: `ready` when every check passed, or `flagged` for
 * a person when a check still failed after the one regeneration, or no
 * model could answer. The words stay in the `angles` row, never in the
 * event. Subject: `contact:<id>`. Topic: `research`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** The code checks an angle must pass before it reaches review (AC-F040-2, AC-F040-3). */
export const ANGLE_CHECKS = Object.freeze([
  /** A required AI slot of the first email has no text. */
  "slot_missing",
  /** Text for a slot the first email does not have. */
  "slot_unknown",
  /** A required data slot (the contact's first name, the company) has no value; not regenerated. */
  "data_missing",
  /** A claim about the prospect cites no evidence, or one about the product no offer fact. */
  "claim_uncited",
  /** A claim cites a label that is not in the context, or of the wrong kind. */
  "unknown_source",
  /** A cited snippet is not word for word in the stored evidence or offer fact it names. */
  "quote_not_found",
  /** A claim's words are not in the first email. */
  "claim_not_in_email",
  /** A figure in the first email appears in no stored evidence or offer fact. */
  "unsupported_figure",
  /** The first email has more than its workspace's FIRST_EMAIL_MAX_WORDS words. */
  "too_many_words",
  /** The first email has more than its workspace's FIRST_EMAIL_MAX_LINKS links. */
  "too_many_links",
] as const);

/** As version 1, and whether the email reads as sentences (CR-173). */
export const ANGLE_CHECKS_V2 = Object.freeze([
  ...ANGLE_CHECKS,
  /** The opener, bridge or ask does not end as a sentence, or the ask is not a question. */
  "sentence_incomplete",
] as const);
export type AngleCheck = (typeof ANGLE_CHECKS_V2)[number];

/** Why an angle waits for a person instead of reaching review ready. */
export const ANGLE_FLAG_REASONS = Object.freeze([
  /** A check still failed after the regeneration, or a data slot is empty. */
  "check_failed",
  /** The model's answer failed validation twice. */
  "invalid_output",
  /** The workspace's monthly model spend reached its cap. */
  "spend_cap",
  /** No model or key could be reached. */
  "no_model",
] as const);
export type AngleFlagReason = (typeof ANGLE_FLAG_REASONS)[number];

const drafted = {
  contactId: idSchema("ct"),
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  personaVersion: z.number().int().positive(),
  runId: idSchema("cor"),
  status: z.enum(["ready", "flagged"]),
  /** 1, or 2 after the regeneration; 0 when no model answered. */
  attempts: z.number().int().nonnegative(),
  reason: z.enum(ANGLE_FLAG_REASONS).nullable(),
};

export const ANGLE_EVENTS = Object.freeze({
  /**
   * A person asked for the first email of someone added to a company after
   * its research (CR-175): `runId` is the research run it is written from.
   */
  angleRequested: defineEvent(
    "angle.requested",
    1,
    z.strictObject({
      contactId: idSchema("ct"),
      companyId: idSchema("co"),
      personaId: idSchema("prs"),
      runId: idSchema("cor"),
    }),
    { topic: "research" },
  ),
  /** An angle was written for a contact from a research run, ready for review or flagged. */
  angleDrafted: defineEvent(
    "angle.drafted",
    1,
    z.strictObject({ ...drafted, failedChecks: z.array(z.enum(ANGLE_CHECKS)) }),
    { topic: "research" },
  ),
  /** As version 1, with the sentence check, and the checks each try failed, in order (CR-173). */
  angleDraftedV2: defineEvent(
    "angle.drafted",
    2,
    z.strictObject({
      ...drafted,
      failedChecks: z.array(z.enum(ANGLE_CHECKS_V2)),
      attemptChecks: z.array(z.array(z.enum(ANGLE_CHECKS_V2))),
    }),
    { topic: "research" },
  ),
});
