/** The Slack setting's data (F-031): whether a webhook is saved (masked), saving and removing it. */
import { useGetSlackNotifications, useRemoveSlackWebhook, useSaveSlackWebhook } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export function useSlack() {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useGetSlackNotifications({}, { enabled: chosen });
}

export function useSlackChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["getSlackNotifications"] });
  return { save: useSaveSlackWebhook({ onSuccess }), remove: useRemoveSlackWebhook({ onSuccess }) };
}
