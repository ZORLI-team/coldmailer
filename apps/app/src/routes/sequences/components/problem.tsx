/** A sequence request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const message =
    error.code === "auth.forbidden"
      ? t("sequences.forbidden")
      : error.code === "sequence.version_changed"
        ? t("sequences.versionChanged")
        : error.code === "sequence.footer_required"
          ? t("sequences.footer.missingTitle")
          : error.message;
  return (
    <Notice tone="caution" title={t("sequences.problemTitle")} role="alert">
      {message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
