/**
 * The OutboundMessage every sender hands the send interface (F-024): the
 * sequence engine (T-039) for first emails and steps, the inbox (T-036) for
 * replies, and the API and MCP tools later. It is parsed with zod before
 * anything happens (CL-CODE-04). What it answers is a `SendOutcome`.
 */
import {
  SEND_IDEMPOTENCY_KEY_MAX_CHARACTERS,
  SEND_RECIPIENTS_MAX,
  TEMPLATE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { idSchema, type Id } from "@ce/core/ids";
import { SLOT_NAME_PATTERN } from "@ce/core/templates";
import { messageIdSchema } from "@ce/adapters";
import { z } from "zod";
import { turnSchema } from "../../objects/mailbox-coordinator/pacing/state.ts";

/** The reasons of `send.blocked`, as its catalog entry lists them. */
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
export type SendBlockReason = (typeof SEND_BLOCK_REASONS)[number];

const recipientSchema = z.strictObject({
  address: z.email().max(320),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\r\n]*$/)
    .nullable()
    .default(null),
});

const slotValues = z.record(
  z.string().regex(SLOT_NAME_PATTERN),
  z.string().max(TEMPLATE_MAX_CHARACTERS).nullable(),
);

const templateSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stored"), templateId: idSchema("tpl") }),
  z.strictObject({
    kind: z.literal("inline"),
    subject: z.string().max(TEMPLATE_MAX_CHARACTERS),
    body: z.string().max(TEMPLATE_MAX_CHARACTERS),
  }),
]);

/** Where a reply goes: its thread, and the headers that keep it there. */
const threadSchema = z.strictObject({
  threadId: idSchema("thr").nullable().default(null),
  inReplyTo: messageIdSchema.nullable(),
  references: z.array(messageIdSchema),
  providerThreadId: z.string().min(1).max(200).nullable(),
});

export const outboundMessageSchema = z
  .strictObject({
    workspaceId: idSchema("ws"),
    mailboxId: idSchema("mbx"),
    /** The caller's key for this one message, such as `<enrolment>:<step>` or `<draft>:<version>`. */
    idempotencyKey: z.string().min(1).max(SEND_IDEMPOTENCY_KEY_MAX_CHARACTERS),
    /** `cold`: a first email or sequence step; `reply`: an answer in a thread. */
    purpose: z.enum(["cold", "reply"]),
    /** A sequence email's turn at its mailbox's slots (CR-201); absent for anything else. */
    turn: turnSchema.optional(),
    /** A sequence's first email, which must pass the content lint (AC-F024-3). */
    firstEmail: z.boolean().default(false),
    to: z.array(recipientSchema).min(1).max(SEND_RECIPIENTS_MAX),
    cc: z.array(recipientSchema).max(SEND_RECIPIENTS_MAX).default([]),
    template: templateSchema,
    /** Slot values: `data` from the contact and company, `ai` from the angle writer. */
    values: z
      .strictObject({ data: slotValues.default({}), ai: slotValues.default({}) })
      .default({ data: {}, ai: {} }),
    thread: threadSchema.nullable().default(null),
    /**
     * The compliance footer of a cold email: written after the body, before
     * the signature, and outside the first-email lint, which reads only what
     * the sender wrote (CR-139), as the review's check does.
     */
    footer: z
      .strictObject({ optOutLine: z.string(), postalAddress: z.string() })
      .nullable()
      .default(null),
    /** The member sending, whose signature is used (with the mailbox's). */
    senderUserId: z.string().min(1).max(200).nullable().default(null),
    /** False leaves the signature off. */
    signature: z.boolean().default(true),
    /** A user id, an agent id or `system`, for the row and the events. */
    actor: z.string().min(1).max(200),
    /** When a person asked for it: later than its mark as not sent, it goes again (CR-220). */
    askedAt: z.number().int().nullable().default(null),
    correlationId: z.string().min(1).max(200),
    causationId: idSchema("evt").nullable().default(null),
  })
  .refine((message) => message.to.length + message.cc.length <= SEND_RECIPIENTS_MAX, {
    error: "too many recipients",
    path: ["cc"],
  })
  .refine(
    (message) => message.purpose !== "cold" || (message.to.length === 1 && message.cc.length === 0),
    {
      error: "a cold email goes to one person, so its unsubscribe link is theirs",
      path: ["to"],
    },
  )
  .refine((message) => message.purpose !== "reply" || message.thread !== null, {
    error: "a reply names its thread",
    path: ["thread"],
  });
export type OutboundMessage = z.input<typeof outboundMessageSchema>;
export type ParsedOutboundMessage = z.output<typeof outboundMessageSchema>;

export interface SentMessage {
  readonly messageId: Id<"msg">;
  readonly rfcMessageId: string;
  readonly sentAt: number;
  readonly providerThreadId: string | null;
}

export type SendOutcome =
  | ({ readonly outcome: "sent" } & SentMessage)
  /** The same idempotency key was sent before: nothing was sent again (AC-F024-1). */
  | ({ readonly outcome: "already_sent" } & SentMessage)
  /** Another attempt with this key is sending right now, or stopped before the provider answered. */
  | { readonly outcome: "in_progress"; readonly messageId: Id<"msg"> | null }
  | {
      readonly outcome: "blocked";
      readonly reason: SendBlockReason;
      readonly code: string;
      readonly details: Readonly<Record<string, unknown>>;
    }
  /** Pacing: try again at `retryAt` with the same key, which keeps its slot. */
  | {
      readonly outcome: "deferred";
      readonly retryAt: number;
      readonly reason: "slot" | "daily_cap" | "window";
    }
  | {
      readonly outcome: "failed";
      readonly messageId: Id<"msg">;
      readonly code: string;
      readonly retryable: boolean;
    };

/** Where a message's raw RFC 5322 copy lives in R2 (docs/ARCHITECTURE.md, Data). */
export function rawKeyOf(workspaceId: Id<"ws">, messageId: Id<"msg">): string {
  return `raw/${workspaceId}/${messageId}.eml`;
}

/** `<msg_...@outreach.example>`: the message id at the sending mailbox's domain. */
export function rfcMessageIdOf(messageId: Id<"msg">, mailboxAddress: string): string {
  const domain = mailboxAddress.slice(mailboxAddress.lastIndexOf("@") + 1).toLowerCase();
  return `<${messageId.toLowerCase()}@${domain}>`;
}
