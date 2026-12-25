/**
 * What one mailbox's coordinator keeps for pacing and the catch-up sync, in
 * its Durable Object storage beside the token state (`../state.ts`). It is
 * kept for every mailbox, SMTP and IMAP ones included, which have no token
 * state. Slots and bounces carry the caller's key (the outbound message's
 * idempotency key) and a time only: no address, subject or body.
 */
import { idSchema } from "@ce/core/ids";
import { z } from "zod";

/** A send's key: the send interface's idempotency key for the message. */
export const slotKeySchema = z.string().min(1).max(200);

/** What paused the mailbox's sends: a limit it passed, or a person. */
export const PAUSE_REASONS = Object.freeze([
  "bounce_rate",
  "refusal_rate",
  "complaint_rate",
  "manual",
] as const);
export type PauseReason = (typeof PAUSE_REASONS)[number];

const timed = z.strictObject({ key: slotKeySchema, at: z.number().int() });

/** The ramp's progress in days the mailbox had slots on: a pause does not climb it (CR-139). */
const rampDaysSchema = z.strictObject({
  /** How many days had slots, the last one included. */
  used: z.number().int().positive(),
  /** The last of them (a UTC day number, `dayOf`). */
  lastDay: z.number().int(),
});
export type RampDays = z.infer<typeof rampDaysSchema>;

/** Whose slot it is: cold sends queue in order; replies go ahead of queued cold sends (CR-049). */
export const slotPrioritySchema = z.enum(["cold", "reply"]);
export type SlotPriority = z.infer<typeof slotPrioritySchema>;

/** A reserved slot; `reply` marks a reply's, which queued cold sends wait behind (CR-049). */
const slot = timed.extend({
  reply: z.literal(true).optional(),
  /** A follow-up's, which first emails not yet due move back for (CR-201). */
  followUp: z.literal(true).optional(),
});

/** A sequence email's turn (CR-201): what decides who goes first, and when its recipient may be written to. */
export const turnSchema = z.strictObject({
  followUp: z.boolean(),
  /** Since when it waits: a first email's enrolment, a follow-up's due time. */
  since: z.number().int(),
  timeZone: z.string().min(1).max(100),
  /** The send window in that time zone; null when it does not apply (a test mailbox). */
  window: z
    .strictObject({
      days: z.array(z.string()).readonly(),
      start: z.string(),
      end: z.string(),
    })
    .nullable(),
});
export type Turn = z.infer<typeof turnSchema>;

/** An email with no slot yet, and when it asks again. */
const waitingSchema = turnSchema.extend(timed.shape);
export type Waiting = z.infer<typeof waitingSchema>;

export const pacingStateSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  /** The first slot ever reserved. */
  rampStartedAt: z.number().int().nullable(),
  /** The ramp's sending days; null before the first, or in a state kept before CR-139. */
  rampDays: rampDaysSchema.nullable().default(null),
  /** Reserved send slots, kept for the bounce window and today's count. */
  slots: z.array(slot).readonly(),
  /** Sequence emails the day had no room for (CR-201). */
  waiting: z.array(waitingSchema).readonly().default([]),
  /** Bounces the inbound sync reported, kept for the bounce window. */
  bounces: z.array(timed).readonly(),
  /** Sends refused by a spam filter or sender rule, and sends reported as spam (CR-169). */
  refusals: z.array(timed).readonly().default([]),
  complaints: z.array(timed).readonly().default([]),
  /** When a person last resumed the mailbox: the bounce window starts no earlier. */
  windowStartsAt: z.number().int().nullable(),
  /** Set while the mailbox's sends are paused. */
  pausedAt: z.number().int().nullable(),
  /** Why; null while not paused, and in a pause kept before CR-169 (the bounce rate's). */
  pausedFor: z.enum(PAUSE_REASONS).nullable().default(null),
  /** When the next catch-up sync is due, or null before the mailbox is known. */
  catchUpAt: z.number().int().nullable(),
  lastCatchUpAt: z.number().int().nullable(),
  /** No more slots or catch-up syncs (the workspace was archived). */
  stopped: z.boolean(),
});
export type PacingState = z.infer<typeof pacingStateSchema>;

/** The key of the pacing state in the object's storage. */
export const PACING_KEY = "pacing";

/** Who the pacing state is about. */
export const pacingIdentitySchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
});
export type PacingIdentity = z.infer<typeof pacingIdentitySchema>;

export function newPacingState(identity: PacingIdentity): PacingState {
  return {
    ...identity,
    rampStartedAt: null,
    rampDays: null,
    slots: [],
    waiting: [],
    bounces: [],
    refusals: [],
    complaints: [],
    windowStartsAt: null,
    pausedAt: null,
    pausedFor: null,
    catchUpAt: null,
    lastCatchUpAt: null,
    stopped: false,
  };
}
