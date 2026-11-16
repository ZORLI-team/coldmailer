/** A models request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t } from "../../../../messages/index.ts";

export function Problem({ error }: { error: ApiError | null }) {
  if (error === null) return null;
  const message =
    error.code === "auth.forbidden"
      ? t("models.forbidden")
      : error.code === "auth.recent_sign_in_required"
        ? t("models.recentSignIn")
        : error.message;
  return (
    <Notice tone="caution" title={t("models.problemTitle")} role="alert">
      {message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
