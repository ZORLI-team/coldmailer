/** Whether a workspace is chosen: queries that need one wait until it is. */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";

export function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}
