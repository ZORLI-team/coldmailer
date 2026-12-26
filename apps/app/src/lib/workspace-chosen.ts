/** Whether a workspace is chosen: queries that need one wait until it is. */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";

export function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

/** Signed in, the workspaces listed, and none yet: the first one is still to make (CR-126). */
export function useNoWorkspace(): boolean {
  const { workspaces, loaded, error } = useSaaSWorkspaces();
  return loaded && error === null && workspaces.length === 0;
}

/** The list could not be read and no workspace is open: "none" would be a guess (CR-225). */
export function useWorkspacesFailed(): boolean {
  const { currentWorkspace, error } = useSaaSWorkspaces();
  return error !== null && currentWorkspace === null;
}
