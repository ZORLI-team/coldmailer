/** An offer request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "offers.forbidden",
  "offer.version_changed": "offers.versionChanged",
  "offer.address_refused": "offers.addressRefused",
  "offer.page_unreachable": "offers.pageUnreachable",
  "offer.draft_failed": "offers.draftFailed",
  "offer.answers_full": "offers.answersFull",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  return (
    <Notice tone="caution" title={t("offers.problemTitle")} role="alert">
      {known === undefined ? error.message : t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
