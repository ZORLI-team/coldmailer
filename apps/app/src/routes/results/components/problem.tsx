/** A results request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  return (
    <Notice tone="caution" title={t("results.problemTitle")} role="alert">
      {error.code === "auth.forbidden" ? t("results.forbidden") : error.message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
