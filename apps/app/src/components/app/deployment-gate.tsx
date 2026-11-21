/**
 * Asks the API where the deployment stands (its `/config.json`, through
 * @ce/client): ready, so the app runs under BuildBase's provider; waiting for
 * first-run setup, so only the setup page and error pages open (AC-F009-1);
 * or broken, so the start-up error explains what to fix.
 */
import { useGetConfig, type ApiClient } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useMemo } from "react";
import { readyDeployment, waitsForSetup, type Deployment } from "../../lib/deployment.ts";
import { createSessionStore } from "../../lib/session.ts";
import { AppRouter } from "./app-router.tsx";
import { LoadingScreen } from "./loading-screen.tsx";
import { StartError } from "./start-error.tsx";

/** BuildBase's SDK is large, so it loads after start-up (budget: APP_INITIAL_JS_MAX_KB). */
const BuildBaseProvider = lazy(() =>
  import("./buildbase-provider.tsx").then((module) => ({ default: module.BuildBaseProvider })),
);

export function DeploymentGate({ api }: { api: ApiClient }) {
  const queryClient = useQueryClient();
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
