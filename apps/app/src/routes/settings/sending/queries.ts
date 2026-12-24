/**
 * The sending rules' data (CR-139): read and save the `sending` workspace
 * section (`apps/api/src/features/send/settings.ts`): how fast each mailbox
 * sends, the bounces that pause it, and how long a first email may be.
 */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { DAILY_CAP_WARMED, RAMP_START_PER_DAY, RAMP_STEP_PER_DAY } from "@ce/core/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export const SENDING_SECTION = "sending";

export interface SendingRules {
  dailyCap: number;
  rampStartPerDay: number;
  rampStepPerDay: number;
  spacingMinSeconds: number;
  spacingMaxSeconds: number;
  /** A share of sends, 0 to 1. */
  bouncePauseRate: number;
  /** Fewer bounces than this never pause a mailbox (CR-183). */
  bouncePauseMin: number;
  firstEmailMaxWords: number;
  firstEmailMaxLinks: number;
}

export const RULE_KEYS = [
  "dailyCap",
  "rampStartPerDay",
  "rampStepPerDay",
  "spacingMinSeconds",
  "spacingMaxSeconds",
  "bouncePauseRate",
  "bouncePauseMin",
  "firstEmailMaxWords",
  "firstEmailMaxLinks",
] as const satisfies readonly (keyof SendingRules)[];

/** The section's value, or null when a field is missing (the server always sends all). */
export function rulesOf(value: Record<string, unknown>): SendingRules | null {
  const rules: Partial<Record<keyof SendingRules, number>> = {};
  for (const key of RULE_KEYS) {
    const field = value[key];
    if (typeof field !== "number") return null;
    rules[key] = field;
  }
  return rules as SendingRules;
}

export function useSendingRules() {
  return useGetSetting({ path: { section: SENDING_SECTION } }, { enabled: useWorkspaceChosen() });
}

export type SendingLimits = Pick<SendingRules, "dailyCap" | "rampStartPerDay" | "rampStepPerDay">;

/** What a workspace that saved no rules sends at. */
const DEFAULT_LIMITS: SendingLimits = {
  dailyCap: DAILY_CAP_WARMED,
  rampStartPerDay: RAMP_START_PER_DAY,
  rampStepPerDay: RAMP_STEP_PER_DAY,
};

/**
 * The workspace's daily cap and warm-up ramp, for screens that tell a person
 * how much a mailbox sends (CR-156). Undefined until the rules are read; the
 * defaults when they cannot be.
 */
export function useSendingLimits(): SendingLimits | undefined {
  const setting = useSendingRules();
  if (setting.isError) return DEFAULT_LIMITS;
  if (setting.data === undefined) return undefined;
  return rulesOf(setting.data.setting.value) ?? DEFAULT_LIMITS;
}

export function useSaveSendingRules() {
  const queryClient = useQueryClient();
  return useUpdateSetting({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
}
