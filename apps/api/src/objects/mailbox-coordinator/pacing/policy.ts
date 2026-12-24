/**
 * The pacing policy of one mailbox (F-021, docs/plan/CONSTANTS.md Sending):
 * its warmed daily cap, the ramp a new mailbox climbs to it, the random gap
 * between two sends, and the bounce rate and count that pause it. Each defaults to its
 * constant; these are workspace-scoped constants, so the send interface may
 * pass the workspace's own values, which are checked here.
 */
import {
  BOUNCE_PAUSE_MIN,
  BOUNCE_PAUSE_RATE,
  DAILY_CAP_WARMED,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  SEND_SPACING_MAX_SECONDS,
  SEND_SPACING_MIN_SECONDS,
} from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";

const fields = {
  /** Sends a day once the mailbox is warmed. */
  dailyCap: z.number().int().positive(),
  /** The daily cap on the ramp's first day. */
  rampStartPerDay: z.number().int().positive(),
  /** How much the daily cap grows each day until it reaches `dailyCap`. */
  rampStepPerDay: z.number().int().nonnegative(),
  spacingMinSeconds: z.number().int().nonnegative(),
  spacingMaxSeconds: z.number().int().nonnegative(),
  /** A bounce rate above this, over BOUNCE_PAUSE_WINDOW_DAYS, pauses the mailbox. */
  bouncePauseRate: z.number().min(0).max(1),
  /** Fewer bounces than this in that window never pause it (CR-183). */
  bouncePauseMin: z.number().int().positive(),
};

export const pacingPolicySchema = z
  .strictObject(fields)
  .refine((policy) => policy.spacingMinSeconds <= policy.spacingMaxSeconds, {
    error: "the shortest gap between sends is longer than the longest",
    path: ["spacingMinSeconds"],
  });
export type PacingPolicy = z.infer<typeof pacingPolicySchema>;

/** What a caller may pass: any of the fields, the rest from the constants. */
export const pacingPolicyInputSchema = z.strictObject(fields).partial();
export type PacingPolicyInput = z.input<typeof pacingPolicyInputSchema>;

export const DEFAULT_PACING_POLICY: PacingPolicy = Object.freeze({
  dailyCap: DAILY_CAP_WARMED,
  rampStartPerDay: RAMP_START_PER_DAY,
  rampStepPerDay: RAMP_STEP_PER_DAY,
  spacingMinSeconds: SEND_SPACING_MIN_SECONDS,
  spacingMaxSeconds: SEND_SPACING_MAX_SECONDS,
  bouncePauseRate: BOUNCE_PAUSE_RATE,
  bouncePauseMin: BOUNCE_PAUSE_MIN,
});

/** The policy to apply: the given fields over the constants, checked as a whole. */
export function resolvePolicy(input: PacingPolicyInput | undefined): PacingPolicy {
  const given = parseWith(pacingPolicyInputSchema, input ?? {}, { source: "pacing policy" });
  return parseWith(
    pacingPolicySchema,
    { ...DEFAULT_PACING_POLICY, ...given },
    {
      source: "pacing policy",
    },
  );
}
