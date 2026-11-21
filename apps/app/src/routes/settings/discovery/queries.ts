/**
 * Settings: discovery's data (F-036, CR-071): the discovery providers and
 * whether this workspace may run each, the workspace's `discovery` settings
 * section (which providers it turned on), and the changes: turning one on
 * or off, saving or forgetting its key. Every change refreshes the list.
 */
import {
  useGetSetting,
  useListDiscoveryProviders,
  useRemoveDiscoveryKey,
  useSaveDiscoveryKey,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type DiscoveryProvider = Schemas.DiscoveryProvider;

/** The workspace settings section listing the discovery providers it turned on. */
export const DISCOVERY_SECTION = "discovery";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useDiscoveryProviders() {
  return useListDiscoveryProviders({}, { enabled: useWorkspaceChosen() });
}

export function useDiscoverySetting() {
  return useGetSetting({ path: { section: DISCOVERY_SECTION } }, { enabled: useWorkspaceChosen() });
}

/** The providers the stored section turns on (none when it holds anything else). */
export function enabledOf(value: Readonly<Record<string, unknown>>): string[] {
  const { enabled } = value;
  return Array.isArray(enabled)
    ? enabled.filter((each): each is string => typeof each === "string")
    : [];
}

export function useDiscoveryChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    Promise.all(
      ["listDiscoveryProviders", "getSetting"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  return {
    saveKey: useSaveDiscoveryKey({ onSuccess }),
    forgetKey: useRemoveDiscoveryKey({ onSuccess }),
    // Refreshed on a refusal too, so a change someone else made shows (409).
    saveSetting: useUpdateSetting({ onSettled: onSuccess }),
  };
}
