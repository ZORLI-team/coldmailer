/**
 * Asks the API where the deployment stands (its `/config.json`, through
 * @ce/client): ready, so the app runs under BuildBase's provider; waiting for
 * first-run setup, so only the setup page and error pages open (AC-F009-1);
 * or broken, so the start-up error explains what to fix.
 */
import { useGetConfig, type ApiClient } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo } from "react";
import { readyDeployment, waitsForSetup, type Deployment } from "../../lib/deployment.ts";
import { createSessionStore } from "../../lib/session.ts";
import { AppRouter } from "./app-router.tsx";
import { LoadingScreen } from "./loading-screen.tsx";
import { StartError } from "./start-error.tsx";

/**
 * BuildBase's SDK is large, so it is its own chunk (budget:
 * APP_INITIAL_JS_MAX_KB). Its download starts when the gate mounts, at the
 * same time as the config request, not after it (CR-123, PERF-15).
 */
let providerModule: Promise<typeof import("./buildbase-provider.tsx")> | null = null;
function loadProvider() {
  providerModule ??= import("./buildbase-provider.tsx").catch((error: unknown) => {
    // Not kept, so mounting the gate again asks again.
    providerModule = null;
    throw error;
  });
  return providerModule;
}

const BuildBaseProvider = lazy(() =>
  loadProvider().then((module) => ({ default: module.BuildBaseProvider })),
);

export function DeploymentGate({ api }: { api: ApiClient }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    // A download that fails is told where the provider is drawn (StartBoundary).
    loadProvider().catch(() => undefined);
  }, []);
  const config = useGetConfig(undefined, { retry: false, staleTime: Infinity });
  const session = useMemo(() => createSessionStore(api), [api]);
  const setupPending = config.isError && waitsForSetup(config.error);
  const data = config.data;
  const deployment = useMemo<Deployment | null>(() => {
    if (setupPending) return { status: "setup", apiBaseUrl: api.baseUrl };
    return data === undefined ? null : readyDeployment(data);
  }, [setupPending, data, api.baseUrl]);
  const context = useMemo(
    () => (deployment === null ? null : { queryClient, api, deployment, session }),
    [deployment, queryClient, api, session],
  );

  if (config.isError && !setupPending)
    return <StartError error={config.error} onRetry={() => void config.refetch()} />;
  if (context === null || deployment === null) return <LoadingScreen />;
  if (deployment.status === "setup") return <AppRouter key="setup" context={context} />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <BuildBaseProvider buildbase={deployment.buildbase} api={api} session={session}>
        <AppRouter key="ready" context={context} />
      </BuildBaseProvider>
    </Suspense>
  );
}
