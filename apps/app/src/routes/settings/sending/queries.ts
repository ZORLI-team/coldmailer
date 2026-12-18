/**
 * The sending rules' data (CR-139): read and save the `sending` workspace
 * section (`apps/api/src/features/send/settings.ts`): how fast each mailbox
 * sends, the bounce rate that pauses it, and how long a first email may be.
 */
import { useGetSetting, useUpdateSetting } from "@ce/client";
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

export function useSaveSendingRules() {
  const queryClient = useQueryClient();
  return useUpdateSetting({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
}
