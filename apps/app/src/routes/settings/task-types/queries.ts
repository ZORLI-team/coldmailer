/** The short reply of the `agent_work` workspace section (CR-185): read and saved. */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

/** The workspace settings section (`apps/api/src/features/tasks/replies/setting.ts`). */
const path = { section: "agent_work" };

interface AgentWork {
  readonly holdingReply: string | null;
}

export function useAgentWork() {
  const queryClient = useQueryClient();
  const read = useGetSetting({ path }, { enabled: useWorkspaceChosen() });
  const save = useUpdateSetting({
    // After a refusal too: another person's change is loaded, so the form shows what is true.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
  const setting = read.data?.setting;
  const holding = setting?.value["holdingReply"];
  return {
    /** The short reply that goes out first when an answer takes long: empty for none, undefined until read. */
    holdingReply: setting === undefined ? undefined : typeof holding === "string" ? holding : "",
    error: read.error ?? save.error,
    saving: save.isPending,
    change: (value: AgentWork, onSuccess: () => void) => {
      if (setting === undefined) return;
      save.mutate({ path, body: { value: { ...value }, version: setting.version } }, { onSuccess });
    },
  };
}
