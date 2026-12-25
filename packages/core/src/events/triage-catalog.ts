/**
 * Triage events (F-027, built by T-033), spread into `MAIL_EVENT_CATALOG` by
 * `catalog.ts`, which is at its line limit. Payloads carry ids, the intent,
 * the actions it asks for and dates, never the reply's text, summary,
 * questions or a referred person's address (those stay in the triage row).
 * Subject: `message:<id>`, the inbound message that was triaged.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Every label a triaged message can carry (docs/REFERENCE.md, triage intent table). */
export const TRIAGE_INTENT_VALUES = Object.freeze([
  "interested",
  "meeting_request",
  "question",
  "objection",
  "not_now",
  "not_interested",
  "out_of_office",
  "referral",
  "wrong_person",
  "unsubscribe",
  "auto_reply",
  "bounce",
] as const);

/**
 * What the intent table asks for, carried out by the features that own each
 * piece: the sequence engine stops or pauses enrolments, notifications tell
 * the owner, prospects close a contact, schedule a follow-up and create the
 * referred person. Triage itself suppresses the address (`suppress`).
 */
export const TRIAGE_ACTION_VALUES = Object.freeze([
  "stop_company",
  "stop_contact",
  "pause_contact",
  "suppress",
  "close_contact",
  "notify_owner",
  "follow_up",
  "create_referral",
] as const);

/** Whether a reply is drafted, and how (docs/REFERENCE.md, "Draft a reply"). */
export const TRIAGE_REPLY_VALUES = Object.freeze(["full", "short", "none"] as const);

/** Whose turn it is to say what a reply is. */
export const TRIAGE_REVIEW_REASONS = Object.freeze([
  /** An agent of the workspace: a task asks for it (CR-185). */
  "agent",
  /** A person: agents do not read replies here (CR-186). */
  "person",
  // Only on rows from before the built-in AI was removed (CR-186).
  "low_confidence",
  "invalid_output",
  "no_model",
  "spend_cap",
] as const);

const day = z.iso.date();
const ids = {
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
};

export const TRIAGE_EVENTS = Object.freeze({
  /**
   * A message from outside was labelled: by the header rules (`rules`, for
   * bounces, auto-replies and unsubscribe mail), an agent or a person
   * (`model` is the built-in AI of before CR-186). `actions` are what the
   * intent table asks of the features that own them; `resumeOn` is the day
   * an out-of-office pause ends, `followUpOn` the day of a not-now follow-up.
   */
  triageCompleted: defineEvent(
    "triage.completed",
    1,
    z.strictObject({
      ...ids,
      intent: z.enum(TRIAGE_INTENT_VALUES),
      confidence: z.number().min(0).max(1).nullable(),
      source: z.enum(["rules", "model", "person", "agent"]),
      actions: z.array(z.enum(TRIAGE_ACTION_VALUES)),
      reply: z.enum(TRIAGE_REPLY_VALUES),
      resumeOn: day.nullable(),
      followUpOn: day.nullable(),
    }),
    { topic: "ai" },
  ),
  /**
   * The thread is labelled Needs a look: the header rules did not say what
   * it is, so an agent (`agent`, CR-185) or a person (`person`) is to.
   * Nothing automatic runs until one does.
   */
  triageNeedsReview: defineEvent(
    "triage.needs_review",
    1,
    z.strictObject({
      ...ids,
      reason: z.enum(TRIAGE_REVIEW_REASONS),
      intent: z.enum(TRIAGE_INTENT_VALUES).nullable(),
      confidence: z.number().min(0).max(1).nullable(),
    }),
    { topic: "ai" },
  ),
  /**
   * The day a not-now reply named has come (CR-139): the mailbox's owner is
   * told to follow up. Subject: `thread:<id>`.
   */
  followUpDue: defineEvent(
    "follow_up.due",
    1,
    z.strictObject({
      threadId: idSchema("thr"),
      mailboxId: idSchema("mbx"),
      messageId: idSchema("msg"),
      contactId: idSchema("ct").nullable(),
      dueOn: day,
    }),
    { topic: "ai" },
  ),
  /**
   * Someone who showed interest wrote nothing for NUDGE_AFTER_DAYS after our
   * answer (CR-196). `messageId` is their last reply. Subject: `thread:<id>`.
   */
  conversationQuiet: defineEvent(
    "conversation.quiet",
    1,
    z.strictObject({
      threadId: idSchema("thr"),
      mailboxId: idSchema("mbx"),
      messageId: idSchema("msg"),
      contactId: idSchema("ct").nullable(),
      dueOn: day,
    }),
    { topic: "ai" },
  ),
});
