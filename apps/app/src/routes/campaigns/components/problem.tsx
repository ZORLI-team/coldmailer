/** A campaign request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "campaigns.forbidden",
  "campaign.launch_checks_failed": "campaigns.problem.checks",
  "campaign.sequence_in_use": "campaigns.problem.sequenceInUse",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  return (
    <Notice tone="caution" title={t("campaigns.problemTitle")} role="alert">
      {known === undefined ? error.message : t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
