/** The rules that add tasks (CR-185): the list, and writing, changing and removing one. */
import { useChangeTaskRule, useCreateTaskRule, useListTaskRules, type Schemas } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type TaskRule = Schemas.TaskRule;

export function useTaskRules() {
  return useListTaskRules({}, { enabled: useWorkspaceChosen() });
}

export function useRuleChanges() {
  const queryClient = useQueryClient();
  // After a refusal too: another person's change is loaded, so the list shows what is true.
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ["listTaskRules"] });
  return { create: useCreateTaskRule({ onSettled }), change: useChangeTaskRule({ onSettled }) };
}
