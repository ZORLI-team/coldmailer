/** Whether agents read and answer replies (CR-185): read and save the `agent_work` workspace section. */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

/** The workspace settings section (`apps/api/src/features/tasks/replies/setting.ts`). */
const path = { section: "agent_work" };

/** `on` is undefined until the setting is read. */
export function useAgentReplies() {
  const queryClient = useQueryClient();
  const read = useGetSetting({ path }, { enabled: useWorkspaceChosen() });
  const save = useUpdateSetting({
    // After a refusal too: another person's change is loaded, so the switch shows what is true.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
  const setting = read.data?.setting;
  return {
    on: setting === undefined ? undefined : setting.value["replies"] === true,
    error: read.error ?? save.error,
    saving: save.isPending,
    change: (replies: boolean, onSuccess: () => void) => {
      if (setting === undefined) return;
      save.mutate(
        { path, body: { value: { ...setting.value, replies }, version: setting.version } },
        { onSuccess },
      );
    },
  };
}
