/**
 * What outreach can be for (CR-255): the workspace's goals, read by the
 * goal settings, offers, persona templates and wins, and the changes people
 * make to them.
 */
import {
  useArchiveGoal,
  useListGoals,
  useRestoreGoal,
  useSaveGoal,
  type Schemas,
} from "@ce/client";
import { useRefresher } from "../../lib/refresh.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";

export type Goal = Schemas.Goal;
export type GoalInput = Schemas.GoalInput;

export function useGoals(archived = false, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useListGoals(
    { query: archived ? { archived: "true" } : {} },
    { enabled: chosen && enabled },
  );
}

/** The goal with this key; archived ones are read only when it is not in use. */
export function useGoal(key: string | null) {
  const active = useGoals();
  const inUse = active.data?.items.find((goal) => goal.key === key);
  const older = useGoals(true, key !== null && active.isSuccess && inUse === undefined);
  const goal = inUse ?? older.data?.items.find((each) => each.key === key);
  return {
    goal,
    isPending: goal === undefined && (active.isPending || older.isPending),
    error: active.error ?? older.error,
  };
}

export function useGoalChanges() {
  const refresh = useRefresher()("listGoals");
  return {
    save: useSaveGoal({ onSuccess: refresh }),
    archive: useArchiveGoal({ onSuccess: refresh }),
    restore: useRestoreGoal({ onSuccess: refresh }),
  };
}

export type GoalChanges = ReturnType<typeof useGoalChanges>;
