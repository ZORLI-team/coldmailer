/**
 * A mailbox request that failed, or a connection the provider's return
 * reported as failed: what happened and how to fix it, with the reference
 * to quote when the API gave one.
 */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "mailbox.address_taken": "mailboxConnect.problem.address_taken",
  "mailbox.connected_by_another_member": "mailboxConnect.problem.connected_by_another_member",
  "mailbox.oauth_denied": "mailboxConnect.problem.oauth_denied",
  "mailbox.oauth_state_invalid": "mailboxConnect.problem.oauth_state_invalid",
  "mailbox.oauth_other_person": "mailboxConnect.problem.oauth_other_person",
  "mailbox.provider_app_unusable": "mailboxConnect.problem.provider_app_unusable",
  "mailbox.provider_failed": "mailboxConnect.problem.provider_failed",
  "mailbox.provider_unavailable": "mailboxConnect.problem.provider_unavailable",
  "mailbox.workspace_inactive": "mailboxConnect.problem.workspace_inactive",
  "mailbox.limit_reached": "mailboxConnect.problem.limit_reached",
  "auth.forbidden": "mailboxConnect.forbidden",
};

/** The words for an error code; the API's own message (or a general line) for others. */
export function problemText(code: string, fallback: string | null = null): string {
  const key = KNOWN[code];
  if (key !== undefined) return t(key);
  return fallback ?? t("mailboxConnect.problem.other", { code });
}

export function Problem({ error }: { error: ApiError | null }) {
  if (error === null) return null;
  return (
    <Notice tone="caution" title={t("mailboxConnect.problemTitle")} role="alert">
      {problemText(error.code, error.message)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
