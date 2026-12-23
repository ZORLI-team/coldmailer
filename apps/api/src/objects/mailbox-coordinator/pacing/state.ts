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
const slot = timed.extend({ reply: z.literal(true).optional() });

/**
 * Why a paused mailbox is paused: the bounce rate, or a person (`manual`,
 * CR-168). Null on a paused mailbox means the bounce rate: a state kept
 * before CR-168 has no reason.
 */
export const pauseReasonSchema = z.enum(["bounce_rate", "manual"]);
export type PauseReason = z.infer<typeof pauseReasonSchema>;

export const pacingStateSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  /** The first slot ever reserved. */
  rampStartedAt: z.number().int().nullable(),
  /** The ramp's sending days; null before the first, or in a state kept before CR-139. */
  rampDays: rampDaysSchema.nullable().default(null),
  /** Reserved send slots, kept for the bounce window and today's count. */
  slots: z.array(slot).readonly(),
  /** Bounces the inbound sync reported, kept for the bounce window. */
  bounces: z.array(timed).readonly(),
  /** When a person last lifted a bounce pause: the bounce window starts no earlier. */
  windowStartsAt: z.number().int().nullable(),
  /** Set while the bounce rate or a person keeps the mailbox's sends paused. */
  pausedAt: z.number().int().nullable(),
  pausedFor: pauseReasonSchema.nullable().default(null),
  /** When the next catch-up sync is due, or null before the mailbox is known. */
  catchUpAt: z.number().int().nullable(),
  lastCatchUpAt: z.number().int().nullable(),
  /** No more slots or catch-up syncs (the workspace was archived). */
  stopped: z.boolean(),
});
export type PacingState = z.infer<typeof pacingStateSchema>;

/** Why the mailbox is paused, or null when it is not. */
export function pauseReasonOf(
  state: Pick<PacingState, "pausedAt" | "pausedFor">,
): PauseReason | null {
  return state.pausedAt === null ? null : (state.pausedFor ?? "bounce_rate");
}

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
    bounces: [],
    windowStartsAt: null,
    pausedAt: null,
    pausedFor: null,
    catchUpAt: null,
    lastCatchUpAt: null,
    stopped: false,
  };
}
