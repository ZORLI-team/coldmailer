/**
 * The new campaign wizard's data (T-093): the draft it builds (read from the
 * server, so the wizard resumes where it was left on any device), what a
 * campaign is made of, and the workspace's companies. Changes reuse the
 * campaign screens' hooks, which refresh what they touch.
 */
import { useGetCampaign, useListCompanies } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

/** The draft the wizard is building; nothing is read before there is one. */
export function useDraft(id: string | undefined) {
  const chosen = useWorkspaceChosen();
  return useGetCampaign({ path: { id: id ?? "" } }, { enabled: chosen && id !== undefined });
}

/** The first page of the workspace's companies: enough to know whether there are any. */
export function useCompanies() {
  return useListCompanies({}, { enabled: useWorkspaceChosen() });
}
