/**
 * Settings: models' data (F-026): what the workspace's tasks use, the
 * providers and their keys, this month's usage, the workspace's `models`
 * rules and, for instance admins, the instance's AI Gateway, default models
 * and provider keys (CR-145, audit finding R5). Every change
 * refreshes the overview once it lands.
 */
import {
  useForgetInstanceModelProviderKey,
  useForgetModelProviderKey,
  useGetInstanceSetting,
  useGetModels,
  useGetSetting,
  useRemoveInstanceModelProfile,
  useRemoveModelProfile,
  useSaveInstanceModelProfile,
  useSaveInstanceModelProviderKey,
  useSaveModelProfile,
  useSaveModelProviderKey,
  useUpdateInstanceSetting,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type ModelsOverview = Schemas.ModelsOverview;
export type TaskUse = Schemas.ModelTaskUse;
export type ModelProvider = Schemas.ModelProvider;
export type ModelProfile = Schemas.ModelProfile;

/** The workspace settings section of the rules for members and the spend cap. */
export const MODELS_SECTION = "models";
/** The instance settings section naming AI Gateway. */
export const GATEWAY_SECTION = "model_gateway";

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
    saveInstanceProfile: useSaveInstanceModelProfile({ onSuccess }),
    removeInstanceProfile: useRemoveInstanceModelProfile({ onSuccess }),
    saveInstanceKey: useSaveInstanceModelProviderKey({ onSuccess }),
    forgetInstanceKey: useForgetInstanceModelProviderKey({ onSuccess }),
  };
}

export type ModelChanges = ReturnType<typeof useModelChanges>;
