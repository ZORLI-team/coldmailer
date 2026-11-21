/** A change or action that failed (T-087): what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t } from "../../../../messages/index.ts";

export function Problem({ title, error }: { title: string; error: ApiError | null }) {
  if (error === null) return null;
  return (
    <Notice tone="caution" title={title} role="alert">
      {error.message}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
