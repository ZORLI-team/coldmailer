/**
 * The workspace `sending` settings section (F-010 registry; CR-045): the
 * workspace-scoped sending constants a workspace admin may change within
 * the instance's limits: the daily cap, the ramp, the gap between sends,
 * the bounces that pause a mailbox, and the first-email lint's limits.
 * The send interface passes them to the coordinator's `reserveSlot` and to
 * the lint; anything not set is the constant.
 */
import {
  BOUNCE_PAUSE_MIN,
  BOUNCE_PAUSE_MIN_HIGHEST,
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
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import type { PacingPolicyInput } from "../../objects/mailbox-coordinator/index.ts";
import {
  createSettings,
  defineSettingsSection,
  uncachedSettings,
} from "../../platform/settings/index.ts";

const count = z.number().int().nonnegative();

export const sendingSection = defineSettingsSection({
  key: "sending",
  scope: "workspace",
  description:
    "How fast each mailbox sends (daily cap, ramp, gap between sends), the bounce rate and the fewest bounces that pause it, and how long a first email may be.",
  schema: z
    .strictObject({
      dailyCap: count.min(1),
      rampStartPerDay: count.min(1),
      rampStepPerDay: count,
      spacingMinSeconds: count,
      spacingMaxSeconds: count,
      bouncePauseRate: z.number().min(0).max(1),
      // A value saved before CR-183 has none: it takes the default instead of being refused.
      bouncePauseMin: count.min(1).max(BOUNCE_PAUSE_MIN_HIGHEST).default(BOUNCE_PAUSE_MIN),
      firstEmailMaxWords: count.min(1),
      firstEmailMaxLinks: count,
    })
    .refine((value) => value.spacingMinSeconds <= value.spacingMaxSeconds, {
      error: "the shortest gap between sends is longer than the longest",
      path: ["spacingMinSeconds"],
    }),
  defaults: {
    dailyCap: DAILY_CAP_WARMED,
    rampStartPerDay: RAMP_START_PER_DAY,
    rampStepPerDay: RAMP_STEP_PER_DAY,
    spacingMinSeconds: SEND_SPACING_MIN_SECONDS,
    spacingMaxSeconds: SEND_SPACING_MAX_SECONDS,
    bouncePauseRate: BOUNCE_PAUSE_RATE,
    bouncePauseMin: BOUNCE_PAUSE_MIN,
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
  /** The highest bounce rate the instance lets this workspace, or a mailbox of it, choose. */
  readonly highestBounceRate: number;
}

/** The workspace's sending values, split into the pacing policy and the lint's limits. */
export async function sendingPolicy(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<SendingPolicy> {
  const settings = createSettings({ runtime, cache: uncachedSettings, logger });
  const record = await settings.forWorkspace(workspaceId).read(sendingSection.key);
  const value = parseWith(sendingSection.schema, record.value, { source: "setting value" });
  const { firstEmailMaxWords, firstEmailMaxLinks, ...pacing } = value;
  return {
    pacing,
    lint: { maxWords: firstEmailMaxWords, maxLinks: firstEmailMaxLinks },
    highestBounceRate:
      record.limits.find((limit) => limit.field === "bouncePauseRate")?.bound ??
      value.bouncePauseRate,
  };
}
