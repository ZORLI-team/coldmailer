/** An inbox request that failed: what happened and what to do, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

/** Codes the inbox explains in its own words; anything else shows the API's message. */
const EXPLAINED: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "inbox.problem.forbidden",
  "resource.not_found": "inbox.problem.notFound",
  "approval.not_allowed": "inbox.problem.notAllowed",
  "approval.not_waiting": "inbox.problem.notWaiting",
  "approval.version_changed": "inbox.problem.versionChanged",
  "drafting.version_changed": "inbox.problem.versionChanged",
  "approval.undo_closed": "inbox.problem.undoClosed",
  "approval.body_invalid": "inbox.problem.bodyInvalid",
  "inbox.nothing_to_label": "inbox.problem.nothingToLabel",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const key = EXPLAINED[error.code];
  return (
    <Notice tone="caution" title={t("inbox.problem.title")} role="alert">
      {key === undefined ? error.message : t(key)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
