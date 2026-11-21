/**
 * The workspace `sending` settings section (F-010 registry; CR-045): the
 * workspace-scoped sending constants a workspace admin may change within
 * the instance's limits: the daily cap, the ramp, the gap between sends,
 * the bounce rate that pauses a mailbox, and the first-email lint's limits.
 * The send interface passes them to the coordinator's `reserveSlot` and to
 * the lint; anything not set is the constant.
 */
import {
  BOUNCE_PAUSE_RATE,
  DAILY_CAP_WARMED,
  FIRST_EMAIL_MAX_LINKS,
  FIRST_EMAIL_MAX_WORDS,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  SEND_SPACING_MAX_SECONDS,
  SEND_SPACING_MIN_SECONDS,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { LintLimits } from "@ce/core/templates";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import type { PacingPolicyInput } from "../../objects/mailbox-coordinator/index.ts";
import {
  createSettings,
  defineSettingsSection,
  type SettingsCache,
} from "../../platform/settings/index.ts";

const count = z.number().int().nonnegative();

export const sendingSection = defineSettingsSection({
  key: "sending",
  scope: "workspace",
  description:
    "How fast each mailbox sends (daily cap, ramp, gap between sends), the bounce rate that pauses it, and how long a first email may be.",
  schema: z
    .strictObject({
      dailyCap: count.min(1),
      rampStartPerDay: count.min(1),
      rampStepPerDay: count,
      spacingMinSeconds: count,
      spacingMaxSeconds: count,
      bouncePauseRate: z.number().min(0).max(1),
      firstEmailMaxWords: count.min(1),
      firstEmailMaxLinks: count,
    })
    .refine((value) => value.spacingMinSeconds <= value.spacingMaxSeconds, {
      message: "the shortest gap between sends is longer than the longest",
      path: ["spacingMinSeconds"],
    }),
  defaults: {
    dailyCap: DAILY_CAP_WARMED,
    rampStartPerDay: RAMP_START_PER_DAY,
    rampStepPerDay: RAMP_STEP_PER_DAY,
    spacingMinSeconds: SEND_SPACING_MIN_SECONDS,
    spacingMaxSeconds: SEND_SPACING_MAX_SECONDS,
    bouncePauseRate: BOUNCE_PAUSE_RATE,
    firstEmailMaxWords: FIRST_EMAIL_MAX_WORDS,
    firstEmailMaxLinks: FIRST_EMAIL_MAX_LINKS,
  },
  limits: {
    dailyCap: "atMost",
    rampStartPerDay: "atMost",
    rampStepPerDay: "atMost",
    spacingMinSeconds: "atLeast",
    bouncePauseRate: "atMost",
    firstEmailMaxWords: "atMost",
    firstEmailMaxLinks: "atMost",
  },
});

export interface SendingPolicy {
  readonly pacing: PacingPolicyInput;
  readonly lint: LintLimits;
}

/** Reads straight from D1 (no KV), so a changed value applies to the next send. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** The workspace's sending values, split into the pacing policy and the lint's limits. */
export async function sendingPolicy(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<SendingPolicy> {
  const settings = createSettings({ runtime, cache: UNCACHED, logger });
  const value = await settings.forWorkspace(workspaceId).value(sendingSection);
  const { firstEmailMaxWords, firstEmailMaxLinks, ...pacing } = value;
  return { pacing, lint: { maxWords: firstEmailMaxWords, maxLinks: firstEmailMaxLinks } };
}
