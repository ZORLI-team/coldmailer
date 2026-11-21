/**
 * Settings: models' data (F-026): what the workspace's tasks use, the
 * providers and their keys, this month's usage, the workspace's `models`
 * rules and, for instance admins, the instance's AI Gateway. Every change
 * refreshes the overview once it lands.
 */
import {
  useForgetModelProviderKey,
  useGetInstanceSetting,
  useGetModels,
  useGetSetting,
  useRemoveModelProfile,
  useSaveModelProfile,
  useSaveModelProviderKey,
  useUpdateInstanceSetting,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type ModelsOverview = Schemas.ModelsOverview;
export type TaskUse = Schemas.ModelTaskUse;
export type ModelProvider = Schemas.ModelProvider;
export type ModelProfile = Schemas.ModelProfile;

/** The workspace settings section of the rules for members and the spend cap. */
export const MODELS_SECTION = "models";
/** The instance settings section naming AI Gateway. */
export const GATEWAY_SECTION = "model_gateway";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useModels() {
  return useGetModels({}, { enabled: useWorkspaceChosen() });
}

export function useModelRules() {
  return useGetSetting({ path: { section: MODELS_SECTION } }, { enabled: useWorkspaceChosen() });
}

export function useGatewaySetting(instanceAdmin: boolean) {
  return useGetInstanceSetting(
    { path: { section: GATEWAY_SECTION } },
    { enabled: instanceAdmin && useWorkspaceChosen() },
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["getModels"] }),
      queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
      queryClient.invalidateQueries({ queryKey: ["getInstanceSetting"] }),
    ]);
}

export function useModelChanges() {
  const onSuccess = useRefresh();
  return {
    saveProfile: useSaveModelProfile({ onSuccess }),
    removeProfile: useRemoveModelProfile({ onSuccess }),
    saveKey: useSaveModelProviderKey({ onSuccess }),
    forgetKey: useForgetModelProviderKey({ onSuccess }),
    saveRules: useUpdateSetting({ onSuccess }),
    saveGateway: useUpdateInstanceSetting({ onSuccess }),
  };
}

export type ModelChanges = ReturnType<typeof useModelChanges>;
