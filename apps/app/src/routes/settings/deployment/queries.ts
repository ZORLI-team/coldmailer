/**
 * The deployment screen's data (T-087): every setup section
 * (`GET /v1/deployment`), each section's test
 * (`POST /v1/deployment/checks/{check}`), run one at a time or all
 * together, and the changes, which reload the sections once they land.
 */
import {
  isApiError,
  useApiClient,
  useBackfillProvisioning,
  useGetDeployment,
  useSaveDeploymentBuildBase,
  useUpdateInstanceSetting,
  type ApiError,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

export type Deployment = Schemas.Deployment;
export type CheckResult = Schemas.DeploymentCheckResult;
export type Check = CheckResult["check"];

/** Every check, in the order the screen shows its sections. */
export const CHECKS: readonly Check[] = [
  "vault",
  "buildbase",
  "app_origins",
  "webhook_secret",
  "api_token",
  "model_gateway",
  "tracking",
  "billing",
  "mcp",
];

export const BILLING_SECTION = "billing";

export interface CheckState {
  running: boolean;
  result: CheckResult | null;
  /** The test itself could not run (signed out, not an admin, the API down). */
  error: ApiError | null;
}

export function useDeployment(enabled: boolean) {
  return useGetDeployment({}, { enabled });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["getDeployment"] });
}

export function useDeploymentChanges() {
  const onSuccess = useRefresh();
  return {
    saveBuildBase: useSaveDeploymentBuildBase({ onSuccess }),
    saveBilling: useUpdateInstanceSetting({ onSuccess }),
    backfill: useBackfillProvisioning(),
    refresh: onSuccess,
  };
}

export type DeploymentChanges = ReturnType<typeof useDeploymentChanges>;

/** Each check's last result; `run` tests one section, `runAll` every one at once. */
export function useChecks() {
  const client = useApiClient();
  const [states, setStates] = useState<Partial<Record<Check, CheckState>>>({});
  const run = useCallback(
    async (check: Check) => {
      setStates((current) => ({
        ...current,
        [check]: { running: true, result: null, error: null },
      }));
      let next: CheckState;
      try {
        const result = await client.call("runDeploymentCheck", { path: { check } });
        next = { running: false, result, error: null };
      } catch (error) {
        // The client answers every failure as an ApiError (status 0 when nothing answered).
        if (!isApiError(error)) throw error;
        next = { running: false, result: null, error };
      }
      setStates((current) => ({ ...current, [check]: next }));
    },
    [client],
  );
  const runAll = useCallback(() => Promise.all(CHECKS.map((check) => run(check))), [run]);
  return { states, run, runAll };
}

export type Checks = ReturnType<typeof useChecks>;
