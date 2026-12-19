/**
 * Loads the signed-in person's BuildBase workspaces once per sign-in, picks
 * the first when none is chosen, and tells the API client which one the app
 * acts in. A switch drops every cached answer, since each was for the old
 * workspace: screens show loading, not the old workspace's data, until the
 * new answers come (CR-139).
 */
import { useSaaSAuth, useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { START_UP_QUERIES } from "../../lib/query-client.ts";
import { currentWorkspace } from "../../lib/workspace.ts";

export function WorkspaceSync() {
  const { isAuthenticated } = useSaaSAuth();
  const {
    workspaces,
    currentWorkspace: chosen,
    fetchWorkspaces,
    setCurrentWorkspace,
  } = useSaaSWorkspaces();
  const queryClient = useQueryClient();

  // Once per sign-in: fetchWorkspaces changes identity whenever the list changes.
  const fetched = useRef(false);
  useEffect(() => {
    if (!isAuthenticated) {
      fetched.current = false;
    } else if (!fetched.current) {
      fetched.current = true;
      void fetchWorkspaces();
    }
  }, [isAuthenticated, fetchWorkspaces]);

  const first = workspaces[0];
  useEffect(() => {
    if (chosen === null && first !== undefined) setCurrentWorkspace(first);
  }, [chosen, first, setCurrentWorkspace]);

  const id = chosen?._id ?? null;
  useEffect(() => {
    if (currentWorkspace.set(id))
      void queryClient.resetQueries({
        predicate: (query) => !START_UP_QUERIES.has(String(query.queryKey[0])),
      });
  }, [id, queryClient]);

  return null;
}
