/** A setup request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";

export function SetupProblem({ error }: { error: ApiError | null }) {
  if (error === null) return null;
  return (
    <Notice tone="caution" title={t("setup.problemTitle")} role="alert">
      {error.message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
