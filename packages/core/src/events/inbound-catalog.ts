/**
 * Inbound sync events (F-025, built by T-031), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry ids, counts and codes, never an address, subject or body; a bounced
 * recipient is named by its address hash only (as the suppression list
 * keeps it). `mail.notification_received` (the push wake-up) is in
 * `catalog.ts` with the Gmail adapter's events. `mailbox.paused` is
 * here too, for the same line limit.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const direction = z.enum(["inbound", "outbound"]);
const message = {
  messageId: idSchema("msg"),
  mailboxId: idSchema("mbx"),
  threadId: idSchema("thr"),
  direction,
};

/** How a message found its thread (docs/REFERENCE.md, thread matching order). */
export const THREAD_MATCH_RULES = Object.freeze([
  "references",
  "provider_thread",
  "sender_subject",
  "new_thread",
] as const);

/** The ARF feedback types that mean the person does not want the mail. */
export const COMPLAINT_FEEDBACK_TYPES = Object.freeze([
  "abuse",
  "fraud",
  "opt-out",
  "opt-out-list",
] as const);

export const INBOUND_EVENTS = Object.freeze({
  /**
   * An outreach message from outside arrived in the mailbox and is stored.
   * Subject: `message:<id>`.
   */
  messageReceived: defineEvent("message.received", 1, z.strictObject(message), { topic: "mail" }),
  /**
   * A message read from the mailbox is stored: its raw copy in R2 at
   * `raw/<workspace>/<message>.eml` and its row in its thread. Emitted for
   * mail from outside (`inbound`) and for what the person wrote from their
   * own mail app in an outreach thread (`outbound`). Triage (T-033) reads it.
   * Subject: `message:<id>`.
   */
  messageStored: defineEvent(
    "message.stored",
    1,
    z.strictObject({ ...message, bounce: z.boolean() }),
    { topic: "mail" },
  ),
  /**
   * Mail read in one sync run that was not outreach and was dropped before
   * storage (AC-F025-1): only how many. Subject: `mailbox:<id>`.
   */
  messageSkipped: defineEvent(
    "message.skipped",
    1,
    z.strictObject({ mailboxId: idSchema("mbx"), count: z.number().int().positive() }),
    { topic: "mail" },
  ),
  /**
   * A message joined a thread by `rule`, or opened one (`new_thread`), with
   * the thread's contact and company when known. Subject: `thread:<id>`.
   */
  threadMatched: defineEvent(
    "thread.matched",
    1,
    z.strictObject({
      threadId: idSchema("thr"),
      messageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      rule: z.enum(THREAD_MATCH_RULES),
      contactId: idSchema("ct").nullable(),
      companyId: idSchema("co").nullable(),
    }),
    { topic: "mail" },
  ),
  /**
   * A delivery status report says a message the workspace sent did not
   * reach one recipient: `hard` (failed, a 5.x.x status) suppresses the
   * address and counts against the mailbox's bounce rate; `soft` (delayed or
   * 4.x.x) is only recorded. `messageId` is the stored report,
   * `bouncedMessageId` the message that bounced. Subject: `message:<bounced>`.
   */
  bounceDetected: defineEvent(
    "bounce.detected",
    1,
    z.strictObject({
      messageId: idSchema("msg"),
      bouncedMessageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      kind: z.enum(["hard", "soft"]),
      status: z
        .string()
        .regex(/^[245]\.\d{1,3}\.\d{1,3}$/)
        .nullable(),
      recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    { topic: "mail" },
  ),
  /**
   * A complaint report (RFC 5965, ARF) says someone marked a message the
   * workspace sent as spam (CR-169). The person is suppressed everywhere and
   * the report counts against the mailbox that sent it, which may not be the
   * one the report arrived in. Subject: `message:<complained>`.
   */
  complaintReceived: defineEvent(
    "complaint.received",
    1,
    z.strictObject({
      complainedMessageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      feedbackType: z.enum(COMPLAINT_FEEDBACK_TYPES),
      recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    { topic: "mail" },
  ),
  /** Sends from the mailbox are paused (Reconnect needed; the bounce pause is T-027's). */
  mailboxPaused: defineEvent(
    "mailbox.paused",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum(["reconnect_needed", "bounce_rate"]),
    }),
    { topic: "mail" },
  ),
  /** As version 1, with a person's pause and the refusal and complaint limits (CR-168, CR-169). */
  mailboxPausedV2: defineEvent(
    "mailbox.paused",
    2,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum([
        "reconnect_needed",
        "bounce_rate",
        "manual",
        "refusal_rate",
        "complaint_rate",
      ]),
    }),
    { topic: "mail" },
  ),
});
