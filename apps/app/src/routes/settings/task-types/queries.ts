/** Whether agents do the replies and the research (CR-185): read and save the `agent_work` workspace section. */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

/** The workspace settings section (`apps/api/src/features/tasks/replies/setting.ts`). */
const path = { section: "agent_work" };

interface AgentWork {
  readonly replies?: boolean;
  readonly research?: boolean;
  readonly holdingReply?: string | null;
}

/** `replies` and `research` are undefined until the setting is read. */
export function useAgentWork() {
  const queryClient = useQueryClient();
  const read = useGetSetting({ path }, { enabled: useWorkspaceChosen() });
  const save = useUpdateSetting({
    // After a refusal too: another person's change is loaded, so the switch shows what is true.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
  const setting = read.data?.setting;
  const holding = setting?.value["holdingReply"];
  return {
    replies: setting === undefined ? undefined : setting.value["replies"] === true,
    research: setting === undefined ? undefined : setting.value["research"] === true,
    /** The short reply that goes out first when an answer takes long; empty for none. */
    holdingReply: typeof holding === "string" ? holding : "",
    version: setting?.version,
    error: read.error ?? save.error,
    saving: save.isPending,
    change: (value: AgentWork, onSuccess: () => void) => {
      if (setting === undefined) return;
      save.mutate(
        { path, body: { value: { ...setting.value, ...value }, version: setting.version } },
        { onSuccess },
      );
    },
  };
}
