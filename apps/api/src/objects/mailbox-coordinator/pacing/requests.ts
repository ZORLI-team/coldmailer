/**
 * What callers ask of a coordinator's pacing, parsed with zod at the
 * Durable Object's boundary (CL-CODE-04).
 */
import { idSchema } from "@ce/core/ids";
import { z } from "zod";
import { pacingPolicyInputSchema } from "./policy.ts";
import { slotKeySchema, slotPrioritySchema, turnSchema } from "./state.ts";

/** What went wrong with a send, as the mailbox's limits count it. */
export const PROBLEM_KINDS = Object.freeze(["bounce", "refusal", "complaint"] as const);
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

const cause = {
  correlationId: idSchema("cor"),
  causationId: idSchema("evt").nullish(),
};

/** The send interface (T-030) asks for a slot before each send. */
export const reserveSlotInputSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  /** The message's idempotency key: the same key keeps the same slot. */
  key: slotKeySchema,
  /** The workspace's own sending values; the constants otherwise. */
  policy: pacingPolicyInputSchema.optional(),
  /** `reply`: an approved reply, which takes the next free slot ahead of queued cold sends (CR-049). */
  priority: slotPrioritySchema.optional(),
  /** A sequence email's turn: follow-ups first, then who has waited longest (CR-201). */
  turn: turnSchema.optional(),
});
export type ReserveSlotInput = z.input<typeof reserveSlotInputSchema>;

export const releaseSlotInputSchema = z.strictObject({ key: slotKeySchema });
export type ReleaseSlotInput = z.input<typeof releaseSlotInputSchema>;

/**
 * The inbound sync (T-031) reports each problem with a send from the mailbox:
 * a hard bounce, or a refusal or spam report (CR-169).
 */
export const bounceInputSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  /** The send's key, as its slot was reserved. */
  key: slotKeySchema,
  kind: z.enum(PROBLEM_KINDS).default("bounce"),
  policy: pacingPolicyInputSchema.optional(),
  ...cause,
});
export type BounceInput = z.input<typeof bounceInputSchema>;

/** A person pauses the mailbox's sends (CR-168); it may have sent nothing yet. */
export const pauseInputSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  ...cause,
});
export type PauseInput = z.input<typeof pauseInputSchema>;

/** A person resumes a paused mailbox (the mailbox screens, T-040). */
export const resumeInputSchema = z.strictObject(cause);
export type ResumeInput = z.input<typeof resumeInputSchema>;

/** Starts the catch-up sync of a mailbox that has no tokens to track (SMTP and IMAP). */
export const startSyncInputSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
});
export type StartSyncInput = z.input<typeof startSyncInputSchema>;

/** Reads the mailbox now with the catch-up syncs (a push arrived, the mailbox connected). */
export const syncNowInputSchema = z.strictObject(cause);
export type SyncNowInput = z.input<typeof syncNowInputSchema>;

/** The list of waiting emails asks when each should go (CR-202). */
export const forecastInputSchema = z.strictObject({
  policy: pacingPolicyInputSchema.optional(),
  coming: z.array(
    z.strictObject({
      key: slotKeySchema,
      turn: turnSchema,
      /** From when it may go: when it is due. */
      from: z.number().int(),
      /** How long after it each email behind it is due, in ms: they go first when they are. */
      then: z.array(z.number().int().nonnegative()).default([]),
      /** Answer for it even when it falls due later (CR-220). */
      wanted: z.boolean().default(false),
    }),
  ),
});
export type ForecastInput = z.input<typeof forecastInputSchema>;
