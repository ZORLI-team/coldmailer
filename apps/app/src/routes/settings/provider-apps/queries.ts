/**
 * The provider apps screen's data (F-017): the workspace's apps then the
 * instance's, and the changes, which refresh the list once they land.
 */
import {
  useAddInstanceProviderApp,
  useAddProviderApp,
  useListProviderApps,
  useUpdateInstanceProviderApp,
  useUpdateProviderApp,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type ProviderApp = Schemas.ProviderApp;
export type NewProviderApp = Schemas.NewProviderApp;
export type ProviderAppChanges = Schemas.ProviderAppChanges;

/** The apps of the workspace the app acts in, once one is chosen. */
export function useProviderApps() {
  const { currentWorkspace } = useSaaSWorkspaces();
  return useListProviderApps({}, { enabled: currentWorkspace !== null });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["listProviderApps"] });
}

/** Adds an app to the workspace, or (for instance admins) to the instance. */
export function useAddApp() {
  const onSuccess = useRefresh();
  return {
    workspace: useAddProviderApp({ onSuccess }),
    instance: useAddInstanceProviderApp({ onSuccess }),
  };
}

/** Changes an app through the routes of whoever owns it. */
export function useUpdateApp() {
  const onSuccess = useRefresh();
  return {
    workspace: useUpdateProviderApp({ onSuccess }),
    instance: useUpdateInstanceProviderApp({ onSuccess }),
  };
}

export function isInstanceApp(app: ProviderApp): boolean {
  return app.scope === "instance";
}
