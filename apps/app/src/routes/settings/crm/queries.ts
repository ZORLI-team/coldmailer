/**
 * Settings: CRM's data (F-048, AC-F048-4; CR-091): the CRMs and whether
 * this workspace uses each (turned on in the `crm` settings section and
 * holding its own key), that section with its version, and the changes:
 * turning one on or off, saving or removing its key, and importing its
 * do-not-contact domains. Every change refreshes what it touches.
 */
import {
  useGetSetting,
  useImportCrmDoNotContact,
  useListCrms,
  useRemoveCrmKey,
  useSaveCrmKey,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type CrmProvider = Schemas.CrmProvider;
export type CrmImportResult = Schemas.CrmDoNotContactImportResult;

/** The workspace settings section listing the CRMs it turned on. */
export const CRM_SECTION = "crm";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useCrms() {
  return useListCrms({}, { enabled: useWorkspaceChosen() });
}

export function useCrmSetting() {
  return useGetSetting({ path: { section: CRM_SECTION } }, { enabled: useWorkspaceChosen() });
}

/**
 * The section's value with `provider` turned on or off; everything else it
 * holds (HubSpot's pipeline and stage) is kept as saved.
 */
export function withCrm(
  value: Readonly<Record<string, unknown>>,
  provider: string,
  on: boolean,
): Record<string, unknown> {
  const listed = Array.isArray(value["enabled"]) ? value["enabled"] : [];
  const others = listed.filter(
    (each): each is string => typeof each === "string" && each !== provider,
  );
  return { ...value, enabled: on ? [...others, provider] : others };
}

export function useCrmChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    Promise.all(
      ["listCrms", "getSetting"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
  return {
    saveKey: useSaveCrmKey({ onSuccess }),
    removeKey: useRemoveCrmKey({ onSuccess }),
    // Refreshed on a refusal too, so a change someone else made shows (409).
    saveSetting: useUpdateSetting({ onSettled: onSuccess }),
    importDnc: useImportCrmDoNotContact(),
  };
}
