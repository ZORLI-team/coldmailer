/**
 * A request of the outside-provider settings (discovery, contact finding)
 * that failed: what happened and how to fix it, with the reference to quote.
 */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "outsideProviders.forbidden",
  "auth.recent_sign_in_required": "outsideProviders.recentSignIn",
  "resource.conflict": "outsideProviders.conflict",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  return (
    <Notice tone="caution" title={t("outsideProviders.problemTitle")} role="alert">
      {known === undefined ? error.message : t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
