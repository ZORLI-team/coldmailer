/**
 * The review queue's events (F-041, built by T-052), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Topic:
 * `research`. Payloads carry ids and choices, never the email's words.
 *
 * - `angle.approved`: a person approved a contact's angle and the contact
 *   was enrolled; `edited` says whether they changed the first email's
 *   words first (AC-F041-3, read by results, T-054). Subject `contact:<id>`.
 * - `angle.rejected`: a person turned the contact down for a reason from a
 *   fixed list (AC-F041-1). Subject `contact:<id>`.
 * - `angle.rejection_undone`: the person who rejected a contact undid it
 *   within REVIEW_UNDO_SECONDS, so the contact is back in the queue (CR-123).
 *   Subject `contact:<id>`.
 * - `angle.approval_undone` (CR-185): a person took back a group's approvals;
 *   this contact's first email had not been sent, its enrolment stopped, and
 *   it is back in the queue. Subject `contact:<id>`.
 * - `email_group.changed` (CR-185): a group of first emails read by sample
 *   was started, approved, stopped, sent back or undone. Subject
 *   `email_group:<id>`.
 * - `email_group.batch_queued` (CR-185): the next EMAIL_GROUP_BATCH_SIZE
 *   emails of a group are to be approved, or taken back. `baseUrl` is the
 *   API's own address, for the emails' unsubscribe links. Subject
 *   `email_group:<id>`.
 * - `calibration.marked`: a person marked a sample company of a persona's
 *   calibration as a fit or not (AC-F041-2). Subject `company:<id>`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Why a person turns a researched contact down (design/screens/Review.dc.html). */
export const REJECT_REASONS = Object.freeze([
  "not_a_fit",
  "wrong_person",
  "already_customer",
] as const);
export type RejectReason = (typeof REJECT_REASONS)[number];

/** A person's call on a calibration sample company. */
export const CALIBRATION_MARKS = Object.freeze(["fit", "not_fit"] as const);
export type CalibrationMark = (typeof CALIBRATION_MARKS)[number];

/** The states of a group of first emails that is approved by sample (CR-185). */
export const EMAIL_GROUP_STATUSES = Object.freeze([
  "reading",
  "approving",
  "approved",
  "stopped",
  "sent_back",
  "undoing",
  "undone",
] as const);

const angle = {
  contactId: idSchema("ct"),
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  personaVersion: z.number().int().positive(),
  runId: idSchema("cor"),
};

export const REVIEW_EVENTS = Object.freeze({
  /** A contact's angle was approved and the contact enrolled. */
  angleApproved: defineEvent(
    "angle.approved",
    1,
    z.strictObject({
      ...angle,
      edited: z.boolean(),
      sequenceId: idSchema("seq"),
      enrollmentId: idSchema("enr"),
    }),
    { topic: "research" },
  ),
  /** A contact's angle was rejected with a reason. */
  angleRejected: defineEvent(
    "angle.rejected",
    1,
    z.strictObject({ ...angle, reason: z.enum(REJECT_REASONS) }),
    { topic: "research" },
  ),
  /** A rejection was undone; the contact waits for review again. */
  angleRejectionUndone: defineEvent(
    "angle.rejection_undone",
    1,
    z.strictObject({ ...angle, reason: z.enum(REJECT_REASONS) }),
    { topic: "research" },
  ),
  /** An approval was taken back before the email was sent. */
  angleApprovalUndone: defineEvent(
    "angle.approval_undone",
    1,
    z.strictObject({ ...angle, enrollmentId: idSchema("enr") }),
    { topic: "research" },
  ),
  /** A group of first emails came to its next state. */
  emailGroupChanged: defineEvent(
    "email_group.changed",
    1,
    z.strictObject({
      groupId: idSchema("egr"),
      campaignId: idSchema("cmp"),
      status: z.enum(EMAIL_GROUP_STATUSES),
    }),
    { topic: "research" },
  ),
  /** The next emails of a group are to be approved, or their approval taken back. */
  emailGroupBatchQueued: defineEvent(
    "email_group.batch_queued",
    1,
    z.strictObject({
      groupId: idSchema("egr"),
      action: z.enum(["approve", "undo"]),
      baseUrl: z.url(),
    }),
    { topic: "research" },
  ),
  /** A calibration sample company was marked a fit or not. */
  calibrationMarked: defineEvent(
    "calibration.marked",
    1,
    z.strictObject({
      companyId: idSchema("co"),
      personaId: idSchema("prs"),
      personaVersion: z.number().int().positive(),
      mark: z.enum(CALIBRATION_MARKS),
    }),
    { topic: "research" },
  ),
});
