/**
 * "Find companies"' data (F-036, AC-F036-3; CR-071): the discovery
 * providers this workspace may run (on, with its own key) and a search of
 * one; the suggestions are only answered, never saved.
 */
import { useListDiscoveryProviders, useSearchDiscovery, type Schemas } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";

export type DiscoveryProvider = Schemas.DiscoveryProvider;
export type Suggestion = Schemas.DiscoveryResults["items"][number];

export function useDiscoveryProviders() {
  return useListDiscoveryProviders({}, { enabled: useSaaSWorkspaces().currentWorkspace !== null });
}

export function useDiscoverySearch() {
  return useSearchDiscovery();
}
