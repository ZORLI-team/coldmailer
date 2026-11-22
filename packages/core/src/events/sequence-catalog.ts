/**
 * Sequence events (F-032, built by T-039), spread into `MAIL_EVENT_CATALOG`
 * by `catalog.ts`, which is at its line limit. Payloads carry ids, reasons,
 * counts and times, never an address, subject or body. Subject:
 * `enrollment:<id>`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Why an enrolment stopped before its last step (AC-F032-3). */
export const ENROLLMENT_STOP_REASONS = Object.freeze([
  /** The contact replied and triage (or a person) said to stop. */
  "replied",
  /** Someone else at the company replied and triage said to stop the company. */
  "company_replied",
  /** The contact asked to stop. */
  "unsubscribed",
  /** The address is on the suppression list (an unsubscribe, a hard bounce, a deletion). */
  "suppressed",
  /** A step to the address bounced hard. */
  "bounced",
  /** The mailbox cannot send: removed, paused, stopped or waiting to be reconnected. */
  "mailbox_unhealthy",
  /** The mailbox's sending domain does not pass its checks or rules. */
  "domain_not_ready",
  /** A step's template could not be filled, or the first email failed the lint. */
  "content_invalid",
  /** The provider refused a step, or kept failing after every retry. */
  "send_failed",
  "workspace_archived",
  "stopped_by_person",
  /** The Workflow reached SEQUENCE_CHECKS_MAX. */
  "expired",
  /** The Workflow could not be started; the contact can be enrolled again. */
  "not_started",
] as const);

export const ENROLLMENT_PAUSE_REASONS = Object.freeze([
  /** A reply was stored; the next step waits for triage. */
  "reply",
  /** An absence notice: the next step waits until the return date. */
  "out_of_office",
  /** The mailbox was removed; the enrolment waits for another mailbox. */
  "mailbox_removed",
  /**
   * The mailbox or its domain could not send for now (paused, needs
   * reconnecting, a failing DNS check, the domain removed): the step is tried
   * again at `resumeAt`, or as soon as the mailbox or domain is back (CR-123).
   */
  "sending_blocked",
] as const);

const enrollment = {
  enrollmentId: idSchema("enr"),
  sequenceId: idSchema("seq"),
  mailboxId: idSchema("mbx"),
};
const steps = z.number().int().nonnegative();

export const SEQUENCE_EVENTS = Object.freeze({
  /** A contact was enrolled and its Workflow started. */
  enrollmentStarted: defineEvent(
    "enrollment.started",
    1,
    z.strictObject({
      ...enrollment,
      sequenceVersion: z.number().int().positive(),
      contactId: idSchema("ct").nullable(),
      companyId: idSchema("co").nullable(),
    }),
    { topic: "send" },
  ),
  /**
   * The enrolment stopped: no further step is sent. `messageId` is the
   * message that caused it (the reply or the bounced step), when known.
   */
  enrollmentStopped: defineEvent(
    "enrollment.stopped",
    1,
    z.strictObject({
      ...enrollment,
      reason: z.enum(ENROLLMENT_STOP_REASONS),
      stepsSent: steps,
      messageId: idSchema("msg").nullable(),
    }),
    { topic: "send" },
  ),
  /** Every step was sent. */
  enrollmentCompleted: defineEvent(
    "enrollment.completed",
    1,
    z.strictObject({ ...enrollment, stepsSent: steps }),
    { topic: "send" },
  ),
  /** The next step waits: for triage, a return date (`resumeAt`) or another mailbox. */
  enrollmentPaused: defineEvent(
    "enrollment.paused",
    1,
    z.strictObject({
      ...enrollment,
      reason: z.enum(ENROLLMENT_PAUSE_REASONS),
      resumeAt: z.number().int().nullable(),
    }),
    { topic: "send" },
  ),
  /** A paused enrolment goes on with its next step. */
  enrollmentResumed: defineEvent(
    "enrollment.resumed",
    1,
    z.strictObject({ ...enrollment, stepsSent: steps }),
    { topic: "send" },
  ),
});
