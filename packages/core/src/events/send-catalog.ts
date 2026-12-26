/**
 * Send interface events (F-024, built by T-030), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry ids, the caller's idempotency key and codes, never an address,
 * subject or body. Subject: `message:<id>`, or `mailbox:<id>` for a send
 * that was blocked before any message existed.
 */
import { z } from "zod";
import { SEND_IDEMPOTENCY_KEY_MAX_CHARACTERS } from "../constants/index.ts";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const purpose = z.enum(["cold", "reply"]);
/** Set when the outcome was found out later: by a person, or by its copy in the Sent folder (CR-220). */
const settled = z.literal(true).optional();
const idempotencyKey = z.string().min(1).max(SEND_IDEMPOTENCY_KEY_MAX_CHARACTERS);

/** Why a send did not go: a check before the provider was asked said no. */
export const SEND_BLOCK_REASONS = Object.freeze([
  "mailbox_unusable",
  "mailbox_paused",
  "reconnect_needed",
  "mailbox_stopped",
  "domain_not_added",
  "domain_failing",
  "main_domain",
  "too_many_mailboxes",
  "suppressed",
  "template_invalid",
  "slot_empty",
  "lint_failed",
  "recipient_not_allowed",
] as const);

export const SEND_EVENTS = Object.freeze({
  /**
   * A send passed its checks and holds a slot: the message row exists with
   * its Message-ID and the provider is being asked. `attempt` counts from 1;
   * a retry after a failure is the next attempt of the same message.
   */
  sendRequested: defineEvent(
    "send.requested",
    1,
    z.strictObject({
      messageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      purpose,
      idempotencyKey,
      attempt: z.number().int().positive(),
    }),
    { topic: "send" },
  ),
  /**
   * A send was refused before reaching the provider: the mailbox, its
   * domain, a recipient's suppression, the template or the lint said no.
   * `code` is the refusing error code; nothing was stored or sent.
   */
  sendBlocked: defineEvent(
    "send.blocked",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      purpose,
      idempotencyKey,
      reason: z.enum(SEND_BLOCK_REASONS),
      code: z.string().min(1),
    }),
    { topic: "send" },
  ),
  /** The provider accepted the message; its raw copy is in R2 and its row holds the Message-ID. */
  messageSent: defineEvent(
    "message.sent",
    1,
    z.strictObject({
      messageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      purpose,
      threadId: idSchema("thr").nullable(),
      settled,
    }),
    { topic: "send" },
  ),
  /**
   * The provider refused or could not be reached. `retryable` says whether
   * sending again with the same idempotency key may work (rate limits,
   * outages); the message keeps its Message-ID for that retry.
   */
  sendFailed: defineEvent(
    "send.failed",
    1,
    z.strictObject({
      messageId: idSchema("msg"),
      mailboxId: idSchema("mbx"),
      code: z.string().min(1),
      retryable: z.boolean(),
      attempt: z.number().int().positive(),
      settled,
    }),
    { topic: "send" },
  ),
});
