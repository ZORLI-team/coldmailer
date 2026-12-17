/**
 * "Run provisioning backfill" (T-087, T-078): provisions the BuildBase
 * workspaces no webhook provisioned and says how many it did, or why it
 * could not run.
 */
import { Button, Notice } from "@ce/ui";
import { dt } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { DeploymentChanges } from "../queries.ts";

export function Backfill({ backfill }: { backfill: DeploymentChanges["backfill"] }) {
  return (
    <div className="ce-app-form">
      <div className="ce-app-form__actions">
        <Button
          busy={backfill.isPending}
          disabled={backfill.isPending}
          onClick={() => {
            backfill.mutate({});
          }}
        >
          {backfill.isPending ? dt("backfill.busy") : dt("backfill")}
        </Button>
      </div>
      {backfill.data === undefined ? null : (
        <Notice title={dt("backfill.done")} role="status">
          {dt("backfill.result", { ...backfill.data })}
        </Notice>
      )}
      <ApiProblem area="deployment" title={dt("backfill.failed")} error={backfill.error} />
    </div>
  );
}
