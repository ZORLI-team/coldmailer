/**
 * Start-up (AC-F015-2): read the app's `/config.json` for the API's address,
 * build the API client from it, then let the deployment gate ask the API the
 * rest. Nothing about a deployment is in the build.
 */
import { ApiClientProvider, createApiClient, type ApiError } from "@ce/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { loadAppConfig, type AppConfig } from "../../lib/app-config.ts";
import { currentWorkspace } from "../../lib/workspace.ts";
import { DeploymentGate } from "./deployment-gate.tsx";
import { LoadingScreen } from "./loading-screen.tsx";
import { StartError } from "./start-error.tsx";

function Connected({ apiBaseUrl }: { apiBaseUrl: string }) {
  const api = useMemo(
    () => createApiClient({ baseUrl: apiBaseUrl, workspaceId: currentWorkspace.id }),
    [apiBaseUrl],
  );
  return (
    <ApiClientProvider client={api}>
      <DeploymentGate api={api} />
    </ApiClientProvider>
  );
}

export function Bootstrap() {
  const appConfig = useQuery<AppConfig, ApiError>({
    queryKey: ["app-config"],
    queryFn: () => loadAppConfig(),
    retry: false,
    staleTime: Infinity,
  });
  if (appConfig.isPending) return <LoadingScreen />;
  if (appConfig.isError)
    return <StartError error={appConfig.error} onRetry={() => void appConfig.refetch()} />;
  return <Connected apiBaseUrl={appConfig.data.apiBaseUrl} />;
}
